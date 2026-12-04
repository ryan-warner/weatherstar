import { readFileSync, readdirSync, readlinkSync } from 'node:fs';
import { capture, run } from './system.ts';

export interface Connector {
	xName: string;
	status: string;
	modes: string[];
}

export interface Env {
	arch: string;
	osId: string;
	osLike: string;
	prettyName: string;
	user: string;
	home: string;
	hostname: string;
	timezone: string;
	connectors: Connector[];
	displayManagers: string[];
}

const DISPLAY_MANAGERS = ['lightdm.service', 'gdm3.service', 'sddm.service', 'xdm.service', 'lxdm.service'];

export function toXOutput(connector: string): string {
	return connector.replace(/^card\d+-/, '').replace(/^HDMI-A-/, 'HDMI-');
}

function parseOsRelease(text: string): Record<string, string> {
	const out: Record<string, string> = {};
	for (const line of text.split('\n')) {
		const match = /^([A-Z_]+)=(.*)$/.exec(line);
		if (match) out[match[1]] = match[2].replace(/^"|"$/g, '');
	}
	return out;
}

function detectConnectors(): Connector[] {
	const dir = '/sys/class/drm';
	let entries: string[] = [];
	try {
		entries = readdirSync(dir);
	} catch {
		return [];
	}
	const connectors: Connector[] = [];
	for (const name of entries) {
		if (!/^card\d+-(?!Writeback).+$/.test(name)) continue;
		const read = (file: string): string => {
			try {
				return readFileSync(`${dir}/${name}/${file}`, 'utf8');
			} catch {
				return '';
			}
		};
		connectors.push({
			xName: toXOutput(name),
			status: read('status').trim(),
			modes: [...new Set(read('modes').split('\n').filter(Boolean))],
		});
	}
	return connectors.sort((a, b) => Number(b.status === 'connected') - Number(a.status === 'connected'));
}

function detectDisplayManagers(): string[] {
	if (run('systemctl', ['--version']).code !== 0) return [];
	const result = run('systemctl', ['is-enabled', ...DISPLAY_MANAGERS]);
	return result.stdout.split('\n').map((line, i) => (line.trim() === 'enabled' ? DISPLAY_MANAGERS[i] : '')).filter(Boolean);
}

export function detect(): Env {
	let osRelease: Record<string, string> = {};
	try {
		osRelease = parseOsRelease(readFileSync('/etc/os-release', 'utf8'));
	} catch {
		// not Linux
	}
	let timezone = '';
	try {
		timezone = readlinkSync('/etc/localtime').replace(/^.*zoneinfo\//, '');
	} catch {
		// no timezone set
	}
	const mac = process.platform === 'darwin' ? `macOS ${capture('sw_vers', ['-productVersion'])}` : '';
	return {
		arch: process.arch,
		osId: osRelease.ID ?? '',
		osLike: osRelease.ID_LIKE ?? '',
		prettyName: osRelease.PRETTY_NAME ?? (mac || process.platform),
		user: process.env.USER || capture('id', ['-un']),
		home: process.env.HOME ?? '',
		hostname: capture('hostname', []),
		timezone,
		connectors: detectConnectors(),
		displayManagers: detectDisplayManagers(),
	};
}
