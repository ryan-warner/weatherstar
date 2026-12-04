import * as p from '@clack/prompts';
import pc from 'picocolors';

export { p, pc };

export async function prompt<T>(run: () => Promise<T>): Promise<Exclude<T, symbol>> {
	const value = await run();
	if (p.isCancel(value)) {
		p.cancel('Setup cancelled.');
		process.exit(130);
	}
	return value as Exclude<T, symbol>;
}

export function banner(): void {
	p.intro(`${pc.yellow('★')} ${pc.bold('WeatherStar 4000+')} kiosk installer`);
}

export const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
