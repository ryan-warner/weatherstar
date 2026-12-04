import assert from 'node:assert/strict';
import { lstatSync, mkdtempSync, readFileSync, readlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { commandFor } from './system.ts';
import { realRunner } from './setup.ts';

test('commandFor keeps the program name with and without sudo', () => {
	assert.deepEqual(commandFor('systemctl', ['set-default', 'multi-user.target']), [
		'systemctl',
		['set-default', 'multi-user.target'],
	]);
	assert.deepEqual(commandFor('systemctl', ['set-default', 'multi-user.target'], true), [
		'sudo',
		['systemctl', 'set-default', 'multi-user.target'],
	]);
});

test('realRunner.exec runs the program it is given', () => {
	const runner = realRunner();
	assert.doesNotThrow(() => runner.exec('true', []));
	assert.throws(() => runner.exec('sh', ['-c', 'exit 3']), /sh -c exit 3 exited with 3/);
});

test('realRunner.link replaces a regular file with a symlink and keeps a backup', () => {
	const dir = mkdtempSync(join(tmpdir(), 'weatherstar-'));
	const target = join(dir, 'xinitrc');
	const link = join(dir, '.xinitrc');
	writeFileSync(target, 'new');
	writeFileSync(link, 'old');

	realRunner().link(target, link, false);

	assert.ok(lstatSync(link).isSymbolicLink());
	assert.equal(readlinkSync(link), target);
	assert.equal(readFileSync(`${link}.bak`, 'utf8'), 'old');
});
