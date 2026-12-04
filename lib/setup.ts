import { existsSync, lstatSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CONFIG_PATH, REPO_DIR, WS4KP_DIR, serializeConfig, type Config } from './config.ts';
import type { Env } from './detect.ts';
import { capture, commandFor, must, run, type RunOptions } from './system.ts';
import { p, pc, sleep } from './ui.ts';

const PACKAGES = [
	'xserver-xorg-core',
	'xserver-xorg-video-all',
	'xserver-xorg-input-all',
	'xinit',
	'xauth',
	'x11-xserver-utils',
	'chromium-browser',
	'unclutter',
	'matchbox-window-manager',
	'fonts-dejavu-core',
	'git',
	'curl',
	'ca-certificates',
];

const WS4KP_REPO = 'https://github.com/netbymatt/ws4kp.git';
const SYSTEM_UNITS = '/etc/systemd/system';
const GETTY_AUTOLOGIN = `${SYSTEM_UNITS}/getty@tty1.service.d/autologin.conf`;
const UNITS = ['ws4000@.service', 'weatherstar-kiosk@.service'];
const NODE_VERSION = readFileSync(join(REPO_DIR, '.node-version'), 'utf8').trim();

export interface ExecOptions extends RunOptions {
	sudo?: boolean;
	label?: string;
}

export interface Runner {
	dry: boolean;
	begin(): void;
	exec(cmd: string, args: string[], opts?: ExecOptions): void;
	write(path: string, content: string): void;
	link(target: string, link: string, asRoot: boolean, label?: string): void;
	healthy(unit: string, port: string): Promise<boolean>;
	kioskUp(unit: string): Promise<boolean>;
}

export interface ApplyOptions {
	cfg: Config;
	env: Env;
	hostname?: string;
	timezone?: string;
	rebuild: boolean;
	runner: Runner;
}

const nodeDir = (env: Env): string => join(env.home, '.local', 'node');
const nodeBin = (env: Env, name: string): string => join(nodeDir(env), 'bin', name);

function isInstalled(pkg: string): boolean {
	return run('dpkg-query', ['-W', '-f=${Status}', pkg]).stdout.trim() === 'install ok installed';
}

function isSymlink(path: string): boolean {
	try {
		return lstatSync(path).isSymbolicLink();
	} catch {
		return false;
	}
}

function backUp(link: string, asRoot: boolean): void {
	if (!isSymlink(link) && existsSync(link)) {
		if (asRoot) must('sudo', ['mv', link, `${link}.bak`]);
		else renameSync(link, `${link}.bak`);
		p.log.warn(`Moved ${link} to ${link}.bak`);
	}
}

function showJournal(unit: string): void {
	run('sudo', ['journalctl', '-u', unit, '-n', '40', '--no-pager'], { live: true });
}

export function realRunner(): Runner {
	const exec: Runner['exec'] = (cmd, args, opts = {}) => {
		if (opts.label) p.log.step(opts.label);
		must(...commandFor(cmd, args, opts.sudo), opts);
	};
	return {
		dry: false,
		begin() {
			must('sudo', ['-v'], { live: true });
		},
		exec,
		write(path, content) {
			p.log.step('Writing config');
			writeFileSync(path, content);
		},
		link(target, link, asRoot, label) {
			if (label) p.log.step(label);
			backUp(link, asRoot);
			exec('ln', ['-sfn', target, link], { sudo: asRoot });
		},
		async healthy(unit, port) {
			const spinner = p.spinner();
			spinner.start('Waiting for ws4kp to answer');
			const healthy = await waitHealthy(port, 60);
			spinner.stop(healthy ? `ws4kp answers on port ${port}` : 'ws4kp did not answer');
			if (!healthy) showJournal(unit);
			return healthy;
		},
		async kioskUp(unit) {
			const spinner = p.spinner();
			spinner.start('Waiting for X and Chromium');
			await sleep(8000);
			const state = capture('systemctl', ['is-active', unit]);
			spinner.stop(state === 'active' ? 'The kiosk is running' : `The kiosk is ${state}`);
			if (state !== 'active') showJournal(unit);
			return state === 'active';
		},
	};
}

export function dryRunner(): Runner & { print(): void } {
	const plan: string[] = [];
	let config = '';
	const quote = (arg: string): string => (/\s/.test(arg) ? `'${arg}'` : arg);
	return {
		dry: true,
		begin() {},
		exec(cmd, args, opts = {}) {
			const where = opts.cwd ? `  ${pc.dim(`in ${opts.cwd}`)}` : '';
			const [program, argv] = commandFor(cmd, args, opts.sudo);
			plan.push(`${program} ${argv.map(quote).join(' ')}${where}`);
		},
		write(path, content) {
			plan.push(`write ${path}`);
			config = content;
		},
		link(target, link, asRoot) {
			if (existsSync(link) && !lstatSync(link).isSymbolicLink()) {
				plan.push(`${asRoot ? 'sudo ' : ''}mv ${link} ${link}.bak`);
			}
			plan.push(`${asRoot ? 'sudo ' : ''}ln -sfn ${target} ${link}`);
		},
		async healthy(unit, port) {
			plan.push(`wait for ${unit} at http://127.0.0.1:${port}/manifest.json`);
			return true;
		},
		async kioskUp(unit) {
			plan.push(`wait for ${unit} to be active`);
			return true;
		},
		print() {
			p.note(plan.join('\n'), 'Dry run. Nothing was changed. It would:');
			if (config) console.log(`${pc.bold('config')}\n${config}`);
		},
	};
}

async function installPackages(runner: Runner): Promise<void> {
	const missing = PACKAGES.filter((pkg) => !isInstalled(pkg));
	if (!missing.length) {
		p.log.success('Packages are installed');
		return;
	}
	runner.exec('env', ['DEBIAN_FRONTEND=noninteractive', 'apt-get', 'update', '-qq'], { sudo: true, live: true });
	runner.exec('env', [
		'DEBIAN_FRONTEND=noninteractive',
		'apt-get',
		'install',
		'-y',
		'--no-install-recommends',
		...missing,
	], { sudo: true, live: true, label: `Installing ${missing.join(', ')}` });
}

function installNode(env: Env, runner: Runner): void {
	const node = nodeBin(env, 'node');
	const current = existsSync(node) ? capture(node, ['--version']) : '';
	if (current === `v${NODE_VERSION}`) {
		p.log.success(`Node ${NODE_VERSION} is installed`);
		return;
	}
	const arch = env.arch === 'arm64' ? 'arm64' : 'x64';
	const url = `https://nodejs.org/dist/v${NODE_VERSION}/node-v${NODE_VERSION}-linux-${arch}.tar.gz`;
	runner.exec('rm', ['-rf', nodeDir(env)], {
		label: current ? `Replacing Node ${current.replace(/^v/, '')} with ${NODE_VERSION}` : `Installing Node ${NODE_VERSION}`,
	});
	runner.exec('mkdir', ['-p', nodeDir(env)]);
	runner.exec('sh', ['-c', `curl -fsSL ${url} | tar -xz -C ${nodeDir(env)} --strip-components=1`], { live: true });
}

function installWs4kp(env: Env, rebuild: boolean, runner: Runner): void {
	if (!existsSync(join(WS4KP_DIR, '.git'))) {
		if (existsSync(WS4KP_DIR)) throw new Error(`${WS4KP_DIR} exists but is not a git clone. Move it away and run again.`);
		runner.exec('git', ['clone', '--quiet', '--depth', '1', WS4KP_REPO, WS4KP_DIR], { live: true, label: 'Cloning ws4kp' });
	} else {
		p.log.success('ws4kp is cloned');
	}
	const npmOpts = {
		cwd: WS4KP_DIR,
		env: { PATH: `${join(nodeDir(env), 'bin')}:${process.env.PATH}` },
		live: true,
	};
	// npm ci removes node_modules first, so it is reserved for a first install.
	const installed = existsSync(join(WS4KP_DIR, 'node_modules', '.package-lock.json'));
	runner.exec(nodeBin(env, 'npm'), [installed ? 'install' : 'ci', '--ignore-scripts'], {
		...npmOpts,
		label: 'Installing ws4kp dependencies',
	});
	if (rebuild || !existsSync(join(WS4KP_DIR, 'dist', 'index.html'))) {
		runner.exec(nodeBin(env, 'npm'), ['run', 'build'], {
			...npmOpts,
			label: `Building ws4kp ${pc.dim('(a few minutes on a Pi 3)')}`,
		});
	}
}

function configureTargets(env: Env, runner: Runner): void {
	if (env.displayManagers.length) {
		runner.exec('systemctl', ['disable', '--now', ...env.displayManagers], { sudo: true, label: `Disabling ${env.displayManagers.join(', ')}` });
	}
	runner.exec('systemctl', ['set-default', 'multi-user.target'], { sudo: true });
}

async function removeLegacySetup(env: Env, runner: Runner): Promise<void> {
	if (existsSync(GETTY_AUTOLOGIN)) {
		runner.exec('mv', [GETTY_AUTOLOGIN, `${GETTY_AUTOLOGIN}.bak`], {
			sudo: true,
			label: 'Moving the console autologin drop-in aside. The kiosk unit owns tty1.',
		});
	}
	const legacyUnit = join(SYSTEM_UNITS, 'ws4000.service');
	if (existsSync(legacyUnit) && !lstatSync(legacyUnit).isSymbolicLink()) {
		runner.exec('systemctl', ['disable', '--now', 'ws4000.service'], { sudo: true, label: 'Moving the old ws4000.service aside' });
		runner.exec('mv', [legacyUnit, `${legacyUnit}.bak`], { sudo: true });
	}
	if (run('pgrep', ['-u', env.user, '-x', 'Xorg']).code === 0) {
		runner.exec('pkill', ['-u', env.user, '-x', 'Xorg'], { sudo: true, label: 'Stopping the running X server' });
		if (!runner.dry) await sleep(1500);
	}
}

// systemctl enable on an instance whose template lives outside the unit path links the
// instance into /etc/systemd/system. The wants symlinks are written here instead.
function enableUnits(env: Env, runner: Runner): void {
	const wants = join(SYSTEM_UNITS, 'multi-user.target.wants');
	runner.exec('mkdir', ['-p', wants], { sudo: true, label: 'Enabling the units for boot' });
	for (const template of UNITS) {
		const instance = template.replace('@.', `@${env.user}.`);
		const stray = join(SYSTEM_UNITS, instance);
		if (isSymlink(stray)) runner.exec('rm', ['-f', stray], { sudo: true });
		runner.exec('ln', ['-sfn', join(SYSTEM_UNITS, template), join(wants, instance)], { sudo: true });
	}
}

async function startServer(env: Env, port: string, runner: Runner): Promise<void> {
	const unit = `ws4000@${env.user}`;
	runner.exec('systemctl', ['daemon-reload'], { sudo: true });
	runner.exec('systemctl', ['restart', unit], { sudo: true, label: 'Starting ws4000' });
	if (!(await runner.healthy(unit, port))) throw new Error(`ws4kp did not start. The service is ${unit}.`);
}

async function startKiosk(env: Env, runner: Runner): Promise<void> {
	const unit = `weatherstar-kiosk@${env.user}`;
	runner.exec('systemctl', ['restart', unit], { sudo: true, label: 'Starting the kiosk' });
	if (!(await runner.kioskUp(unit))) throw new Error(`The kiosk did not start. The service is ${unit}.`);
}

export async function waitHealthy(port: string, seconds: number): Promise<boolean> {
	const deadline = Date.now() + seconds * 1000;
	while (Date.now() < deadline) {
		try {
			const res = await fetch(`http://127.0.0.1:${port}/manifest.json`, { signal: AbortSignal.timeout(2000) });
			if (res.ok) return true;
		} catch {
			// not up yet
		}
		await sleep(1000);
	}
	return false;
}

export async function apply({ cfg, env, hostname, timezone, rebuild, runner }: ApplyOptions): Promise<void> {
	runner.begin();
	await installPackages(runner);
	installNode(env, runner);
	installWs4kp(env, rebuild, runner);
	runner.write(CONFIG_PATH, serializeConfig(cfg));
	runner.link(join(REPO_DIR, 'xinitrc'), join(env.home, '.xinitrc'), false, 'Linking xinitrc and the systemd units to the repo');
	for (const unit of UNITS) {
		runner.link(join(REPO_DIR, unit), join(SYSTEM_UNITS, unit), true);
	}
	configureTargets(env, runner);
	if (hostname) {
		runner.exec('hostnamectl', ['set-hostname', hostname], { sudo: true, label: `Setting hostname to ${hostname}` });
	}
	if (timezone) {
		runner.exec('timedatectl', ['set-timezone', timezone], { sudo: true, label: `Setting timezone to ${timezone}` });
	}
	await removeLegacySetup(env, runner);
	enableUnits(env, runner);
	await startServer(env, cfg.WS4KP_PORT || '8080', runner);
	await startKiosk(env, runner);
}

export async function update(env: Env, port: string, runner: Runner): Promise<void> {
	runner.begin();
	installNode(env, runner);
	const opts = { cwd: WS4KP_DIR, env: { PATH: `${join(nodeDir(env), 'bin')}:${process.env.PATH}` }, live: true };
	runner.exec('git', ['pull', '--ff-only'], { cwd: WS4KP_DIR, live: true, label: 'Updating ws4kp' });
	runner.exec(nodeBin(env, 'npm'), ['install', '--ignore-scripts'], opts);
	runner.exec(nodeBin(env, 'npm'), ['run', 'build'], opts);
	runner.exec('systemctl', ['restart', `ws4000@${env.user}`], { sudo: true });
	if (!(await runner.healthy(`ws4000@${env.user}`, port))) throw new Error('ws4kp did not come back after the update.');
}
