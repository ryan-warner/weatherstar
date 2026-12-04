import { existsSync, lstatSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export type Config = Record<string, string>;

export const REPO_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const CONFIG_PATH = join(REPO_DIR, 'config');
export const EXAMPLE_PATH = join(REPO_DIR, 'config.example');
export const WS4KP_DIR = join(process.env.HOME ?? '', 'ws4kp');

export const DISPLAYS: { key: string; label: string }[] = [
	{ key: 'WSQS_hazards', label: 'Hazards' },
	{ key: 'WSQS_current_weather', label: 'Current Conditions' },
	{ key: 'WSQS_latest_observations', label: 'Latest Observations' },
	{ key: 'WSQS_hourly', label: 'Hourly Forecast' },
	{ key: 'WSQS_hourly_graph', label: 'Hourly Graph' },
	{ key: 'WSQS_travel', label: 'Travel Cities' },
	{ key: 'WSQS_regional_forecast', label: 'Regional Forecast' },
	{ key: 'WSQS_local_forecast', label: 'Local Forecast' },
	{ key: 'WSQS_extended_forecast', label: 'Extended Forecast' },
	{ key: 'WSQS_almanac', label: 'Almanac' },
	{ key: 'WSQS_spc_outlook', label: 'SPC Outlook' },
	{ key: 'WSQS_radar', label: 'Local Radar' },
	{ key: 'WSQS_future_radar', label: 'Future Radar' },
];

const BARE_VALUE = /^[A-Za-z0-9@._+:,={}()[\]-]+$/;

function parseValue(raw: string): string {
	if (raw.startsWith("'")) {
		const end = raw.indexOf("'", 1);
		return end === -1 ? raw.slice(1) : raw.slice(1, end);
	}
	if (raw.startsWith('"')) {
		let end = -1;
		for (let i = 1; i < raw.length; i += 1) {
			if (raw[i] === '"' && raw[i - 1] !== '\\') {
				end = i;
				break;
			}
		}
		if (end === -1) return raw.slice(1);
		return raw.slice(1, end).replaceAll('\\"', '"').replaceAll('\\\\', '\\');
	}
	const hash = raw.indexOf(' #');
	return (hash === -1 ? raw : raw.slice(0, hash)).trim();
}

export function quoteValue(value: string): string {
	if (BARE_VALUE.test(value)) return value;
	if (!value.includes("'")) return `'${value}'`;
	if (!value.includes('$') && !value.includes('\\')) return `"${value.replaceAll('"', '\\"')}"`;
	throw new Error(`This value cannot be stored in config (it has both ' and $): ${value}`);
}

export function parseConfig(text: string): Config {
	const out: Config = {};
	for (const raw of text.split('\n')) {
		const line = raw.trim();
		if (!line || line.startsWith('#')) continue;
		const eq = line.indexOf('=');
		if (eq === -1) continue;
		out[line.slice(0, eq).trim()] = parseValue(line.slice(eq + 1).trim());
	}
	return out;
}

export function serializeConfig(cfg: Config): string {
	const seen = new Set<string>();
	const lines = readFileSync(EXAMPLE_PATH, 'utf8').split('\n').map((line) => {
		const match = /^([A-Za-z0-9_]+)=/.exec(line);
		if (!match) return line;
		seen.add(match[1]);
		return `${match[1]}=${quoteValue(cfg[match[1]] ?? '')}`;
	});
	const extra = Object.keys(cfg).filter((key) => !seen.has(key));
	if (extra.length) lines.push('', '## Extra', ...extra.map((key) => `${key}=${quoteValue(cfg[key])}`));
	return lines.join('\n');
}

export function loadConfig(path?: string): Config {
	const base = parseConfig(readFileSync(EXAMPLE_PATH, 'utf8'));
	if (path && existsSync(path)) Object.assign(base, parseConfig(readFileSync(path, 'utf8')));
	return base;
}

export function writeConfig(cfg: Config): void {
	writeFileSync(CONFIG_PATH, serializeConfig(cfg));
}

export function importLegacyXinitrc(): Partial<Config> | null {
	const path = join(process.env.HOME ?? '', '.xinitrc');
	if (!existsSync(path) || lstatSync(path).isSymbolicLink()) return null;
	const text = readFileSync(path, 'utf8');
	if (!text.includes('params=')) return null;

	const out: Partial<Config> = {};
	for (const match of text.matchAll(/params="\$params&([^"=]+)=([^"]*)"/g)) {
		const key = match[1] === 'speed-select' ? 'speed' : match[1];
		if (key === 'txtLocation' || key === 'customFeedEnable') continue;
		out[`WSQS_${key.replaceAll('-', '_')}`] = decodeURIComponent(match[2].replaceAll('+', ' '));
	}
	if (out.WSQS_latLon) {
		try {
			const point = JSON.parse(out.WSQS_latLon) as { lat: number; lon: number };
			out.WSQS_latLon = JSON.stringify({ lat: round4(point.lat), lon: round4(point.lon) });
		} catch {
			// keep the raw value
		}
	}
	const xrandr = /xrandr --output (\S+) --mode (\S+)/.exec(text);
	if (xrandr) {
		out.X_OUTPUT = xrandr[1];
		out.X_MODE = xrandr[2];
	}
	return out;
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;
