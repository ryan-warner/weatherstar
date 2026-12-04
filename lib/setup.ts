import { existsSync, lstatSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CONFIG_PATH, REPO_DIR, WS4KP_DIR, serializeConfig, type Config } from './config';
import type { Env } from './detect';
import { capture, must, run, type RunOptions } from './system';
import { p, pc, sleep } from './ui';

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

const BUN = '.bun/bin/bun';
const bunPath = (env: Env): string => join(env.home, BUN);

function isInstalled(pkg: string): boolean {
	return run('dpkg-query', ['-W', '-f=${Status}', pkg]).stdout === 'install ok installed';
}

function backUp(link: string, asRoot: boolean): void {
	if (!existsSync(link) || lstatSync(link).isSymbolicLink()) return;
	if (asRoot) must('sudo', ['mv', link, `${link}.bak`]);
	else renameSync(link, `${link}.bak`);
	p.log.warn(`Moved ${link} to ${link}.bak`);
}

function showJournal(unit: string): void {
	run('sudo', ['journalctl', '-u', unit, '-n', '40', '--no-pager'], { live: true });
}

export function realRunner(): Runner {
	return {
		dry: false,
		begin() {
			must('sudo', ['-v'], { live: true });
		},
		exec(cmd, args, opts = {}) {
			if (opts.label) p.log.step(opts.label);
			must(opts.sudo ? 'sudo' : cmd, args, opts);
		},
		write(path, content) {
			p.log.step('Writing config');
			writeFileSync(path, content);
		},
		link(target, link, asRoot, label) {
			if (label) p.log.step(label);
			backUp(link, asRoot);
			must(asRoot ? 'sudo' : 'ln', ['ln', '-sfn', target, link]);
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
			plan.push(`${opts.sudo ? 'sudo ' : ''}${cmd} ${args.map(quote).join(' ')}${where}`);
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

function installBun(env: Env, runner: Runner): void {
	const installed = bunPath(env);
	if (existsSync(installed)) {
		p.log.success('Bun is installed');
		return;
	}
	const onPath = capture('sh', ['-c', 'command -v bun']);
	if (onPath) {
		// ws4000@.service calls ~/.bun/bin/bun.
		runner.exec('mkdir', ['-p', join(env.home, '.bun', 'bin')], { label: `Linking ${onPath} into ~/.bun/bin` });
		runner.exec('ln', ['-sfn', onPath, installed]);
		return;
	}
	runner.exec('sh', ['-c', 'curl -fsSL https://bun.sh/install | bash'], { live: true, label: 'Installing bun' });
}

function installWs4kp(env: Env, rebuild: boolean, runner: Runner): void {
	const bun = bunPath(env);
	if (!existsSync(join(WS4KP_DIR, '.git'))) {
		if (existsSync(WS4KP_DIR)) throw new Error(`${WS4KP_DIR} exists but is not a git clone. Move it away and run again.`);
		runner.exec('git', ['clone', '--quiet', '--depth', '1', WS4KP_REPO, WS4KP_DIR], { live: true, label: 'Cloning ws4kp' });
	} else {
		p.log.success('ws4kp is cloned');
	}
	// @parcel/watcher and unrs-resolver ship prebuilt bindings as optional packages; their
	// scripts only build from source, and --trust would write trustedDependencies into the clone.
	runner.exec(bun, ['install', '--ignore-scripts'], { cwd: WS4KP_DIR, live: true, label: 'Installing ws4kp dependencies' });
	if (rebuild || !existsSync(join(WS4KP_DIR, 'dist', 'index.html'))) {
		runner.exec(bun, ['run', 'build'], { cwd: WS4KP_DIR, live: true, label: `Building ws4kp ${pc.dim('(a few minutes on a Pi 3)')}` });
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

async function startServer(env: Env, port: string, runner: Runner): Promise<void> {
	const unit = `ws4000@${env.user}`;
	runner.exec('systemctl', ['daemon-reload'], { sudo: true });
	runner.exec('systemctl', ['enable', unit], { sudo: true });
	runner.exec('systemctl', ['restart', unit], { sudo: true, label: 'Starting ws4000' });
	if (!(await runner.healthy(unit, port))) throw new Error(`ws4kp did not start. The service is ${unit}.`);
}

async function startKiosk(env: Env, runner: Runner): Promise<void> {
	const unit = `weatherstar-kiosk@${env.user}`;
	runner.exec('systemctl', ['enable', unit], { sudo: true });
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
	installBun(env, runner);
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
	await startServer(env, cfg.WS4KP_PORT || '8080', runner);
	await startKiosk(env, runner);
}

export async function update(env: Env, port: string, runner: Runner): Promise<void> {
	const bun = bunPath(env);
	runner.begin();
	runner.exec('git', ['pull', '--ff-only'], { cwd: WS4KP_DIR, live: true, label: 'Updating ws4kp' });
	runner.exec(bun, ['install', '--ignore-scripts'], { cwd: WS4KP_DIR, live: true });
	runner.exec(bun, ['run', 'build'], { cwd: WS4KP_DIR, live: true });
	runner.exec('systemctl', ['restart', `ws4000@${env.user}`], { sudo: true });
	if (!(await runner.healthy(`ws4000@${env.user}`, port))) throw new Error('ws4kp did not come back after the update.');
}
