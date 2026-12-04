import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

// Every command the installer runs goes through stubs that record it, so the real
// runner's whole sequence is checked without root or a Debian machine.

const { detect } = await import('./detect.ts');
const env = { ...detect(), home: mkdtempSync(join(tmpdir(), 'weatherstar-home-')), displayManagers: [] as string[] };
const stubs = mkdtempSync(join(tmpdir(), 'weatherstar-stubs-'));
const log = join(stubs, 'commands.log');
const { HOME, PATH } = process.env;
process.env.HOME = env.home;
process.env.PATH = `${stubs}:${PATH}`;

const record = (name: string): string => `printf '%s %s\\n' '${name}' "$*" >> "${log}"`;
const stub = (file: string, body: string): void => {
	writeFileSync(file, `#!/bin/sh\n${body}\n`);
	chmodSync(file, 0o755);
};
const onPath = (name: string, body: string): void => stub(join(stubs, name), body);

onPath('sudo', record('sudo'));
onPath('dpkg-query', '[ "$3" = "chromium-browser" ] && exit 1; printf "install ok installed"');
onPath('systemctl', `${record('systemctl')}; [ "$1" = "is-active" ] && echo active; exit 0`);
mkdirSync(join(env.home, '.local', 'node', 'bin'), { recursive: true });
stub(join(env.home, '.local', 'node', 'bin', 'node'), 'echo v24.23.0');
stub(join(env.home, '.local', 'node', 'bin', 'npm'), record('npm'));
mkdirSync(join(env.home, 'ws4kp', '.git'), { recursive: true });

const { CONFIG_PATH, REPO_DIR, loadConfig } = await import('./config.ts');
const { apply, realRunner } = await import('./setup.ts');

const server = createServer((_request, response) => response.end('{}'));
await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
const cfg = loadConfig();
cfg.WS4KP_PORT = String((server.address() as { port: number }).port);

const configBefore = existsSync(CONFIG_PATH) ? readFileSync(CONFIG_PATH) : null;

after(() => {
	server.close();
	if (configBefore) writeFileSync(CONFIG_PATH, configBefore);
	else rmSync(CONFIG_PATH, { force: true });
	if (HOME) process.env.HOME = HOME;
	if (PATH) process.env.PATH = PATH;
	rmSync(env.home, { recursive: true, force: true });
	rmSync(stubs, { recursive: true, force: true });
});

test('apply runs every step in order with complete command lines', async () => {
	await apply({ cfg, env, hostname: 'kiosk-test', timezone: 'America/New_York', rebuild: false, runner: realRunner() });

	const lines = readFileSync(log, 'utf8').trim().split('\n');
	assert.deepEqual(lines, [
		'sudo -v',
		'sudo env DEBIAN_FRONTEND=noninteractive apt-get update -qq',
		'sudo env DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends chromium-browser',
		'npm ci --ignore-scripts',
		'npm run build',
		`sudo ln -sfn ${REPO_DIR}/ws4000@.service /etc/systemd/system/ws4000@.service`,
		`sudo ln -sfn ${REPO_DIR}/weatherstar-kiosk@.service /etc/systemd/system/weatherstar-kiosk@.service`,
		'sudo systemctl set-default multi-user.target',
		'sudo hostnamectl set-hostname kiosk-test',
		'sudo timedatectl set-timezone America/New_York',
		'sudo mkdir -p /etc/systemd/system/multi-user.target.wants',
		`sudo ln -sfn /etc/systemd/system/ws4000@.service /etc/systemd/system/multi-user.target.wants/ws4000@${env.user}.service`,
		`sudo ln -sfn /etc/systemd/system/weatherstar-kiosk@.service /etc/systemd/system/multi-user.target.wants/weatherstar-kiosk@${env.user}.service`,
		'sudo systemctl daemon-reload',
		`sudo systemctl restart ws4000@${env.user}`,
		`sudo systemctl restart weatherstar-kiosk@${env.user}`,
		`systemctl is-active weatherstar-kiosk@${env.user}`,
	]);

	const xinitrc = join(env.home, '.xinitrc');
	assert.equal(readlinkSync(xinitrc), join(REPO_DIR, 'xinitrc'));
	assert.match(readFileSync(CONFIG_PATH, 'utf8'), /^WS4KP_PORT=\d+$/m);
});
