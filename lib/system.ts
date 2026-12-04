import { spawnSync } from 'node:child_process';

export interface RunOptions {
	cwd?: string;
	env?: Record<string, string>;
	live?: boolean;
}

export interface RunResult {
	code: number;
	stdout: string;
	stderr: string;
}

function spawn(cmd: string, args: string[], opts: RunOptions): RunResult {
	const result = spawnSync(cmd, args, {
		cwd: opts.cwd,
		env: opts.env ? { ...process.env, ...opts.env } : process.env,
		encoding: 'utf8',
		stdio: opts.live ? 'inherit' : ['ignore', 'pipe', 'pipe'],
		maxBuffer: 64 * 1024 * 1024,
	});
	return { code: result.status ?? 1, stdout: result.stdout ?? '', stderr: result.stderr ?? '' };
}

export const run = (cmd: string, args: string[], opts: RunOptions = {}): RunResult => spawn(cmd, args, opts);

export const sudo = (args: string[], opts: RunOptions = {}): RunResult => spawn('sudo', args, opts);

/** The program and arguments to run, shared by the real and the dry runner. */
export function commandFor(cmd: string, args: string[], asRoot = false): [string, string[]] {
	return asRoot ? ['sudo', [cmd, ...args]] : [cmd, args];
}

export function capture(cmd: string, args: string[], opts: RunOptions = {}): string {
	return spawn(cmd, args, opts).stdout.trim();
}

export function must(cmd: string, args: string[], opts: RunOptions = {}): RunResult {
	const result = spawn(cmd, args, opts);
	if (result.code !== 0) {
		const detail = result.stderr.trim().split('\n').slice(-8).join('\n');
		throw new Error(`${cmd} ${args.join(' ')} exited with ${result.code}${detail ? `\n${detail}` : ''}`);
	}
	return result;
}
