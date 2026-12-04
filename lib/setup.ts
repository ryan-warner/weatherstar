import { existsSync, lstatSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_DIR, WS4KP_DIR, writeConfig, type Config } from './config';
import type { Env } from './detect';
import { capture, must, run } from './system';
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

export interface ApplyOptions {
	cfg: Config;
	env: Env;
	hostname?: string;
	timezone?: string;
	rebuild: boolean;
}

const bunPath = (env: Env): string => join(env.home, '.bun', 'bin', 'bun');

function isInstalled(pkg: string): boolean {
	return run('dpkg-query', ['-W', '-f=${Status}', pkg]).stdout === 'install ok installed';
}

async function installPackages(): Promise<void> {
	const missing = PACKAGES.filter((pkg) => !isInstalled(pkg));
	if (!missing.length) {
		p.log.success('Packages are installed');
		return;
	}
	p.log.step(`Installing ${missing.join(', ')}`);
	must('sudo', ['env', 'DEBIAN_FRONTEND=noninteractive', 'apt-get', 'update', '-qq'], { live: true });
	must('sudo', ['env', 'DEBIAN_FRONTEND=noninteractive', 'apt-get', 'install', '-y', '--no-install-recommends', ...missing], { live: true });
}

function installBun(env: Env): void {
	if (existsSync(bunPath(env))) {
		p.log.success('Bun is installed');
		return;
	}
	p.log.step('Installing bun');
	must('sh', ['-c', 'curl -fsSL https://bun.sh/install | bash'], { live: true });
}

function installWs4kp(env: Env, rebuild: boolean): void {
	const bun = bunPath(env);
	if (!existsSync(join(WS4KP_DIR, '.git'))) {
		if (existsSync(WS4KP_DIR)) throw new Error(`${WS4KP_DIR} exists but is not a git clone. Move it away and run again.`);
		p.log.step('Cloning ws4kp');
		must('git', ['clone', '--quiet', '--depth', '1', WS4KP_REPO, WS4KP_DIR], { live: true });
	} else {
		p.log.success('ws4kp is cloned');
	}
	p.log.step('Installing ws4kp dependencies');
	must(bun, ['install'], { cwd: WS4KP_DIR, live: true });
	if (rebuild || !existsSync(join(WS4KP_DIR, 'dist', 'index.html'))) {
		p.log.step(`Building ws4kp ${pc.dim('(a few minutes on a Pi 3)')}`);
		must(bun, ['run', 'build'], { cwd: WS4KP_DIR, live: true });
	}
}

function replaceLink(target: string, link: string, asRoot: boolean): void {
	if (existsSync(link) && !lstatSync(link).isSymbolicLink()) {
		if (asRoot) must('sudo', ['mv', link, `${link}.bak`]);
		else renameSync(link, `${link}.bak`);
		p.log.warn(`Moved ${link} to ${link}.bak`);
	}
	must(asRoot ? 'sudo' : 'ln', asRoot ? ['ln', '-sfn', target, link] : ['-sfn', target, link]);
}

function linkFiles(env: Env): void {
	replaceLink(join(REPO_DIR, 'xinitrc'), join(env.home, '.xinitrc'), false);
	for (const unit of ['ws4000@.service', 'weatherstar-kiosk@.service']) {
		replaceLink(join(REPO_DIR, unit), join(SYSTEM_UNITS, unit), true);
	}
	p.log.success('Linked xinitrc and the systemd units to the repo');
}

function configureTargets(env: Env): void {
	if (env.displayManagers.length) {
		p.log.step(`Disabling ${env.displayManagers.join(', ')}`);
		must('sudo', ['systemctl', 'disable', ...env.displayManagers]);
	}
	must('sudo', ['systemctl', 'set-default', 'multi-user.target']);
}

async function removeLegacySetup(env: Env): Promise<void> {
	if (existsSync(GETTY_AUTOLOGIN)) {
		p.log.step('Moving the console autologin drop-in aside. The kiosk unit owns tty1.');
		must('sudo', ['mv', GETTY_AUTOLOGIN, `${GETTY_AUTOLOGIN}.bak`]);
	}
	const legacyUnit = join(SYSTEM_UNITS, 'ws4000.service');
	if (existsSync(legacyUnit) && !lstatSync(legacyUnit).isSymbolicLink()) {
		p.log.step('Moving the old ws4000.service aside');
		run('sudo', ['systemctl', 'disable', '--now', 'ws4000.service']);
		must('sudo', ['mv', legacyUnit, `${legacyUnit}.bak`]);
	}
	if (run('pgrep', ['-u', env.user, '-x', 'Xorg']).code === 0) {
		p.log.step('Stopping the running X server');
		must('sudo', ['pkill', '-u', env.user, '-x', 'Xorg']);
		await sleep(1500);
	}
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

function showJournal(unit: string): void {
	run('sudo', ['journalctl', '-u', unit, '-n', '40', '--no-pager'], { live: true });
}

async function startServer(env: Env, port: string): Promise<void> {
	const unit = `ws4000@${env.user}`;
	p.log.step('Starting ws4000');
	must('sudo', ['systemctl', 'daemon-reload']);
	must('sudo', ['systemctl', 'enable', unit]);
	must('sudo', ['systemctl', 'restart', unit]);
	const spinner = p.spinner();
	spinner.start('Waiting for ws4kp to answer');
	const healthy = await waitHealthy(port, 60);
	spinner.stop(healthy ? `ws4kp answers on port ${port}` : 'ws4kp did not answer');
	if (!healthy) {
		showJournal(unit);
		throw new Error(`ws4kp did not start. The service is ${unit}.`);
	}
}

async function startKiosk(env: Env): Promise<void> {
	const unit = `weatherstar-kiosk@${env.user}`;
	p.log.step('Starting the kiosk');
	must('sudo', ['systemctl', 'enable', unit]);
	must('sudo', ['systemctl', 'restart', unit]);
	const spinner = p.spinner();
	spinner.start('Waiting for X and Chromium');
	await sleep(8000);
	const state = capture('systemctl', ['is-active', unit]);
	spinner.stop(state === 'active' ? 'The kiosk is running' : `The kiosk is ${state}`);
	if (state !== 'active') {
		showJournal(unit);
		throw new Error(`The kiosk did not start. The service is ${unit}.`);
	}
}

export async function apply({ cfg, env, hostname, timezone, rebuild }: ApplyOptions): Promise<void> {
	must('sudo', ['-v'], { live: true });
	await installPackages();
	installBun(env);
	installWs4kp(env, rebuild);
	p.log.step('Writing config');
	writeConfig(cfg);
	linkFiles(env);
	configureTargets(env);
	await removeLegacySetup(env);
	await startServer(env, cfg.WS4KP_PORT || '8080');
	await startKiosk(env);
	if (hostname) {
		p.log.step(`Setting hostname to ${hostname}`);
		must('sudo', ['hostnamectl', 'set-hostname', hostname]);
	}
	if (timezone) {
		p.log.step(`Setting timezone to ${timezone}`);
		must('sudo', ['timedatectl', 'set-timezone', timezone]);
	}
}

export async function update(env: Env, port: string): Promise<void> {
	must('sudo', ['-v'], { live: true });
	const bun = bunPath(env);
	p.log.step('Updating ws4kp');
	must('git', ['pull', '--ff-only'], { cwd: WS4KP_DIR, live: true });
	must(bun, ['install'], { cwd: WS4KP_DIR, live: true });
	must(bun, ['run', 'build'], { cwd: WS4KP_DIR, live: true });
	must('sudo', ['systemctl', 'restart', `ws4000@${env.user}`]);
	const spinner = p.spinner();
	spinner.start('Restarting ws4kp');
	const healthy = await waitHealthy(port, 60);
	spinner.stop(healthy ? `ws4kp is at ${capture('git', ['describe', '--tags'], { cwd: WS4KP_DIR })}` : 'ws4kp did not answer');
	if (!healthy) throw new Error('ws4kp did not come back after the update.');
}
