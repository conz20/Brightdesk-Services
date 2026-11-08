import test from 'node:test';
import assert from 'node:assert/strict';
import { chmod, mkdtemp, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { JsonStateStore } from '../src/store.js';

test('tightens existing Services state directory and state file permissions on POSIX', {
  skip: process.platform === 'win32'
}, async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'brightdesk-services-permissions-'));
  t.after(() => rm(directory, { recursive: true, force: true }));

  const statePath = join(directory, 'state.json');
  await chmod(directory, 0o755);
  await writeFile(statePath, JSON.stringify({
    schemaVersion: 1,
    devices: {},
    documents: {}
  }), 'utf8');
  await chmod(statePath, 0o644);

  const store = new JsonStateStore(statePath);
  await store.initialize();

  const directoryMode = (await stat(directory)).mode & 0o777;
  const fileMode = (await stat(statePath)).mode & 0o777;

  assert.equal(directoryMode, 0o700, 'state directory must not be accessible to other users');
  assert.equal(fileMode, 0o600, 'state file must not be readable by other users');
});
