#!/usr/bin/env node
import { existsSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { CONFIG_PATH, DISPLAYS, REPO_DIR, importLegacyXinitrc, loadConfig, type Config } from './lib/config.ts';
import { detect, type Connector, type Env } from './lib/detect.ts';
import { nwsPoint, round4, searchPlaces } from './lib/geocode.ts';
import { apply, dryRunner, realRunner, update, type Runner } from './lib/setup.ts';
import { banner, p, pc, prompt } from './lib/ui.ts';

const USAGE = `weatherstar kiosk installer

  node install.ts                        interactive setup
  node install.ts --dry-run              walk through the prompts and print the plan; changes nothing, runs on any OS
  node install.ts --config FILE          start from a config file
  node install.ts --config FILE --yes    no prompts
  node install.ts --update               pull, build and restart ws4kp
  node install.ts --rebuild              rebuild ws4kp even if it is built
`;

const SIMULATED_CONNECTORS: Connector[] = [
	{ xName: 'HDMI-1', status: 'connected', modes: ['1600x900', '1920x1080', '1280x720'] },
	{ xName: 'HDMI-2', status: 'disconnected', modes: [] },
];

const VIEW_MODES = [
	{ value: 'standard', label: 'Standard', hint: 'classic 4:3' },
	{ value: 'wide', label: 'Widescreen', hint: '16:9 backgrounds' },
	{ value: 'wide-enhanced', label: 'Widescreen enhanced', hint: '16:9 with more data on each screen' },
	{ value: 'portrait-enhanced', label: 'Portrait enhanced', hint: '9:16' },
];

const SPEEDS = [
	{ value: '0.50', label: 'Very fast', hint: '2x' },
	{ value: '0.75', label: 'Fast', hint: '1.5x' },
	{ value: '1.00', label: 'Normal' },
	{ value: '1.25', label: 'Slow', hint: '0.75x' },
	{ value: '1.50', label: 'Very slow', hint: '0.67x' },
];

const UNITS = [
	{ value: 'us', label: 'US', hint: '°F, mph' },
	{ value: 'si', label: 'Metric', hint: '°C, km/h' },
];

function guard(env: Env): void {
	const fail = (message: string): never => {
		console.error(`weatherstar: ${message}`);
		process.exit(1);
	};
	if (env.arch !== 'arm64' && env.arch !== 'x64') fail(`Node needs a 64-bit OS. This machine is ${env.arch}.`);
	const family = [env.osId, ...env.osLike.split(' ')].filter(Boolean);
	if (!family.includes('debian')) fail('This installer targets Debian and Raspberry Pi OS.');
	if (env.osId === 'ubuntu' || family.includes('ubuntu')) fail('Ubuntu ships chromium-browser as a snap. Use Debian or Raspberry Pi OS.');
	if (!env.home) fail('HOME is not set.');
}

async function locationStep(cfg: Config, fresh: boolean): Promise<string | undefined> {
	for (;;) {
		const mode = await prompt(() => p.select({
			message: 'How do you want to pick the location?',
			options: [
				{ value: 'search', label: 'Search', hint: 'address, city, ZIP, or place name' },
				{ value: 'coords', label: 'Coordinates', hint: 'latitude and longitude' },
			],
		}));
		let lat: number;
		let lon: number;
		if (mode === 'search') {
			const query = await prompt(() => p.text({
				message: 'Search for a location',
				placeholder: 'Atlanta, GA',
				initialValue: fresh ? undefined : cfg.WSQS_latLonQuery,
			}));
			if (!query.trim()) continue;
			const spinner = p.spinner();
			spinner.start('Searching');
			let places: Awaited<ReturnType<typeof searchPlaces>>;
			try {
				places = await searchPlaces(query.trim());
			} catch (error) {
				spinner.error(error instanceof Error ? error.message : String(error));
				continue;
			}
			if (!places.length) {
				spinner.error(`No results for "${query.trim()}"`);
				continue;
			}
			spinner.stop();
			const pick = await prompt(() => p.select({
				message: 'Pick a result',
				maxItems: 9,
				options: [
					...places.map((place) => ({ value: `${place.lon},${place.lat}`, label: place.name, hint: place.kind })),
					{ value: 'again', label: 'None of these. Search again.' },
				],
			}));
			if (pick === 'again') continue;
			[lon, lat] = pick.split(',').map(Number);
		} else {
			const raw = await prompt(() => p.text({
				message: 'Latitude, longitude',
				placeholder: '33.7494, -84.3478',
				validate: (value) => {
					const parts = (value ?? '').trim().split(/\s*,\s*/).map(Number);
					const ok = parts.length === 2 && parts.every(Number.isFinite)
						&& Math.abs(parts[0]) <= 90 && Math.abs(parts[1]) <= 180;
					return ok ? undefined : 'Use "latitude, longitude", for example 33.7494, -84.3478';
				},
			}));
			[lat, lon] = raw.split(',').map(Number);
		}

		const spinner = p.spinner();
		spinner.start('Checking National Weather Service coverage');
		let point: Awaited<ReturnType<typeof nwsPoint>>;
		try {
			point = await nwsPoint(lat, lon);
		} catch (error) {
			spinner.error(error instanceof Error ? error.message : String(error));
			continue;
		}
		if (!point) {
			spinner.error('The National Weather Service has no forecast grid for this point. ws4kp covers the United States only.');
			continue;
		}
		spinner.stop(`NWS ${point.office}, radar ${point.radar}`);
		p.note(`${pc.bold(`${point.city}, ${point.state}`)}\n${round4(lat)}, ${round4(lon)}\nTimezone ${point.timeZone}`, 'Location');
		const use = await prompt(() => p.confirm({ message: 'Use this location?' }));
		if (!use) continue;
		cfg.WSQS_latLonQuery = `${point.city}, ${point.state}`;
		cfg.WSQS_latLon = JSON.stringify({ lat: round4(lat), lon: round4(lon) });
		return point.timeZone;
	}
}

function inferViewMode(mode: string): string {
	const match = /^(\d+)x(\d+)/.exec(mode);
	if (!match) return 'wide-enhanced';
	const width = Number(match[1]);
	const height = Number(match[2]);
	if (height > width) return 'portrait-enhanced';
	return width / height >= 1.5 ? 'wide-enhanced' : 'standard';
}

async function displayStep(cfg: Config, env: Env): Promise<void> {
	if (!env.connectors.length) {
		p.log.warn('No display connector found. X will choose the output and mode. Set X_OUTPUT and X_MODE in config later.');
		cfg.X_OUTPUT = '';
		cfg.X_MODE = '';
	} else {
		const outputs = [
			...env.connectors.map((c) => ({
				value: c.xName,
				label: c.xName,
				hint: c.status === 'connected' ? (c.modes[0] ? `connected, prefers ${c.modes[0]}` : 'connected') : 'not connected',
			}	)),
			{ value: '', label: 'Auto', hint: 'let X choose' },
		];
		const configuredOutput = outputs.find((option) => option.value === cfg.X_OUTPUT && cfg.X_OUTPUT)?.value;
		cfg.X_OUTPUT = await prompt(() => p.select({
			message: 'Which display output?',
			options: outputs,
			initialValue: configuredOutput || env.connectors.find((c) => c.status === 'connected')?.xName || '',
		}));
		const modes = env.connectors.find((c) => c.xName === cfg.X_OUTPUT)?.modes ?? [];
		if (modes.length) {
			const options = [
				...modes.map((value) => ({ value, label: value })),
				{ value: '', label: 'Auto', hint: `prefers ${modes[0]}` },
			];
			const configuredMode = cfg.X_MODE && options.some((option) => option.value === cfg.X_MODE) ? cfg.X_MODE : '';
			cfg.X_MODE = await prompt(() => p.select({
				message: 'Which resolution?',
				options,
				initialValue: configuredMode || modes[0],
				maxItems: 10,
			}));
		} else {
			cfg.X_MODE = '';
		}
	}
	cfg.WSQS_viewMode = await prompt(() => p.select({
		message: 'Display mode',
		options: VIEW_MODES,
		initialValue: cfg.WSQS_viewMode || inferViewMode(cfg.X_MODE),
	}));
}

async function playbackStep(cfg: Config): Promise<void> {
	cfg.WSQS_units = await prompt(() => p.select({ message: 'Units', options: UNITS, initialValue: cfg.WSQS_units }));
	const speed = SPEEDS.find((option) => Number(option.value) === Number(cfg.WSQS_speed))?.value ?? '1.00';
	cfg.WSQS_speed = await prompt(() => p.select({ message: 'Playback speed', options: SPEEDS, initialValue: speed }));
	const volume = await prompt(() => p.text({
		message: 'Volume (0 to 100)',
		initialValue: String(Math.round(Number(cfg.WSQS_mediaVolume || 0.75) * 100)),
		validate: (value) => (/^\d+$/.test((value ?? '').trim()) && Number(value) <= 100 ? undefined : 'Use a number from 0 to 100'),
	}));
	cfg.WSQS_mediaVolume = (Number(volume) / 100).toFixed(2);
	cfg.WSQS_mediaPlaying = String(await prompt(() => p.confirm({
		message: 'Play music with the forecast?',
		initialValue: cfg.WSQS_mediaPlaying === 'true',
	})));
	cfg.WSQS_scanLines = String(await prompt(() => p.confirm({
		message: 'Scan line effect?',
		initialValue: cfg.WSQS_scanLines !== 'false',
	})));
	const custom = await prompt(() => p.text({
		message: 'Custom scroll text (optional). Separate several with | to alternate.',
		placeholder: 'Welcome home|Thanks for watching',
		initialValue: cfg.WSQS_customTextEnable === 'true' ? cfg.WSQS_customText : '',
	}));
	cfg.WSQS_customText = custom.trim();
	cfg.WSQS_customTextEnable = custom.trim() ? 'true' : 'false';
}

async function displaysStep(cfg: Config): Promise<void> {
	const selected = await prompt(() => p.multiselect({
		message: 'Which displays?',
		options: DISPLAYS.map((display) => ({ value: display.key, label: display.label })),
		initialValues: DISPLAYS.filter((display) => cfg[display.key] === 'true').map((display) => display.key),
		required: false,
		maxItems: 13,
	}));
	for (const display of DISPLAYS) cfg[display.key] = String(selected.includes(display.key));
}

async function systemStep(cfg: Config, env: Env, zone: string | undefined): Promise<void> {
	cfg.WS4KP_PORT = await prompt(() => p.text({
		message: 'Port for ws4kp',
		initialValue: cfg.WS4KP_PORT || '8080',
		validate: (value) => {
			const port = Number((value ?? '').trim());
			return /^\d+$/.test((value ?? '').trim()) && port > 0 && port < 65536 ? undefined : 'Use a port number';
		},
	}));
	cfg.HOSTNAME = (await prompt(() => p.text({
		message: 'Hostname (empty keeps this one)',
		placeholder: env.hostname,
		initialValue: cfg.HOSTNAME || undefined,
		validate: (value) => (/^[a-z0-9-]*$/.test((value ?? '').trim()) ? undefined : 'Use lowercase letters, digits, and dashes'),
	}))).trim();
	if (env.displayManagers.length) {
		const stop = await prompt(() => p.confirm({
			message: `${env.displayManagers.join(', ')} is enabled. The installer disables it and stops it now, which closes any desktop session on this machine. Continue?`,
			initialValue: true,
		}));
		if (!stop) {
			p.cancel('Nothing was changed.');
			process.exit(0);
		}
	}
	if (!zone) return;
	if (zone === env.timezone) {
		cfg.TIMEZONE = zone;
		return;
	}
	const set = await prompt(() => p.confirm({
		message: `Set the system timezone to ${zone}? It is ${env.timezone || 'not set'} now.`,
		initialValue: true,
	}));
	cfg.TIMEZONE = set ? zone : '';
}

function summary(cfg: Config): string {
	const rows: [string, string][] = [
		['Location', `${cfg.WSQS_latLonQuery} (${cfg.WSQS_latLon})`],
		['Output', cfg.X_OUTPUT ? `${cfg.X_OUTPUT} at ${cfg.X_MODE || 'auto'}` : 'auto'],
		['Display mode', cfg.WSQS_viewMode],
		['Units', cfg.WSQS_units],
		['Speed', cfg.WSQS_speed],
		['Volume', cfg.WSQS_mediaVolume],
		['Music', cfg.WSQS_mediaPlaying],
		['Scan lines', cfg.WSQS_scanLines],
		['Custom text', cfg.WSQS_customText || '-'],
		['Displays', DISPLAYS.filter((display) => cfg[display.key] === 'true').map((display) => display.label).join(', ')],
		['Port', cfg.WS4KP_PORT],
		['Hostname', cfg.HOSTNAME || 'unchanged'],
		['Timezone', cfg.TIMEZONE || 'unchanged'],
	];
	return rows.map(([key, value]) => `${key.padEnd(13)} ${value}`).join('\n');
}

async function configureSteps(cfg: Config, env: Env, hasConfig: boolean): Promise<void> {
	const legacy = hasConfig ? null : importLegacyXinitrc();
	if (legacy) {
		Object.assign(cfg, legacy);
		p.log.info('Imported the settings from ~/.xinitrc');
	}
	if (!hasConfig && !legacy) {
		cfg.X_OUTPUT = '';
		cfg.X_MODE = '';
		cfg.WSQS_viewMode = '';
	}

	p.log.step('Location');
	const zone = await locationStep(cfg, !hasConfig && !legacy);

	p.log.step('Display');
	await displayStep(cfg, env);

	p.log.step('Playback');
	await playbackStep(cfg);

	p.log.step('Displays');
	await displaysStep(cfg);

	p.log.step('System');
	await systemStep(cfg, env, zone);
}

async function main(): Promise<void> {
	const { values } = parseArgs({
		options: {
			config: { type: 'string' },
			yes: { type: 'boolean' },
			update: { type: 'boolean' },
			rebuild: { type: 'boolean' },
			help: { type: 'boolean' },
			'dry-run': { type: 'boolean' },
		},
	});
	if (values.help) {
		console.log(USAGE);
		return;
	}

	const dry = values['dry-run'] ?? false;
	const env = detect();
	if (!dry) guard(env);
	banner();
	if (dry) p.log.warn('Dry run. Nothing will be changed.');
	const simulated = dry && env.connectors.length === 0;
	if (simulated) env.connectors = SIMULATED_CONNECTORS;
	p.note(
		[
			env.prettyName,
			`${env.arch} · ${env.user}@${env.hostname} · ${env.timezone || 'no timezone'}`,
			env.connectors.length
				? env.connectors.map((c) => `${c.xName} (${c.status}${simulated ? ', simulated' : ''})`).join(', ')
				: 'no display connector found',
		].join('\n'),
		'This machine',
	);

	const dryRunnerInstance = dry ? dryRunner() : undefined;
	const runner: Runner = dryRunnerInstance ?? realRunner();

	if (values.update) {
		await update(env, loadConfig(existsSync(CONFIG_PATH) ? CONFIG_PATH : undefined).WS4KP_PORT || '8080', runner);
		if (dryRunnerInstance) dryRunnerInstance.print();
		else p.outro('Done.');
		return;
	}

	const configFile = values.config ?? (existsSync(CONFIG_PATH) ? CONFIG_PATH : undefined);
	if (values.yes && !configFile) throw new Error('--yes needs a config. Pass --config FILE or run once with prompts.');
	const cfg = loadConfig(configFile);
	let rebuild = values.rebuild ?? false;

	if (values.yes) {
		p.log.info(`Using ${configFile}`);
	} else {
		if (configFile) {
			const choice = await prompt(() => p.select({
				message: `Found ${configFile}.`,
				options: [
					{ value: 'reuse', label: 'Reuse', hint: 'install again with these settings' },
					{ value: 'reconfigure', label: 'Reconfigure', hint: 'go through the settings again' },
				],
				initialValue: 'reuse',
			}));
			if (choice === 'reconfigure') await configureSteps(cfg, env, true);
		} else {
			await configureSteps(cfg, env, false);
		}

		p.note(summary(cfg), 'Settings');
		const install = await prompt(() => p.confirm({
			message: dry ? 'Show what this would change?' : 'Install with these settings?',
		}));
		if (!install) {
			p.cancel('Nothing was changed.');
			return;
		}
		if (!rebuild && existsSync(`${env.home}/ws4kp/dist/index.html`)) {
			rebuild = await prompt(() => p.confirm({ message: 'Rebuild ws4kp?', initialValue: false }));
		}
	}

	await apply({
		cfg,
		env,
		hostname: cfg.HOSTNAME || undefined,
		timezone: cfg.TIMEZONE || undefined,
		rebuild,
		runner,
	});
	if (dryRunnerInstance) {
		dryRunnerInstance.print();
		p.outro('Dry run complete. Nothing was changed.');
		return;
	}
	p.outro(
		[
			'The forecast will show on the display in a moment.',
			'',
			`  Change settings   cd ${REPO_DIR} && node install.ts`,
			`  Server logs       journalctl -u ws4000@${env.user} -f`,
			`  Restart kiosk     sudo systemctl restart weatherstar-kiosk@${env.user}`,
			`  Config            ${CONFIG_PATH}`,
		].join('\n'),
	);
}

process.on('SIGINT', () => {
	p.cancel('Setup cancelled.');
	process.exit(130);
});

main().catch((error) => {
	p.log.error(error instanceof Error ? error.message : String(error));
	if (process.argv.includes('--dry-run')) p.outro('Dry run failed. Nothing was changed.');
	else p.outro('Setup failed. Fix the problem above and run again. The steps that already finished are kept.');
	process.exit(1);
});
