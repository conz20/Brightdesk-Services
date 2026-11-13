import test from 'node:test';
import assert from 'node:assert/strict';
import { chmod, mkdir, mkdtemp, open, rename, rm, stat, symlink, writeFile } from 'node:fs/promises';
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

test('rejects a symbolic-link state file without changing its target permissions', {
  skip: process.platform === 'win32'
}, async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'brightdesk-services-state-link-'));
  t.after(() => rm(root, { recursive: true, force: true }));

  const dataDirectory = join(root, 'data');
  await mkdir(dataDirectory);
  const target = join(root, 'external-state.json');
  await writeFile(target, JSON.stringify({
    schemaVersion: 1,
    devices: {},
    documents: {}
  }), 'utf8');
  await chmod(target, 0o644);
  await symlink(target, join(dataDirectory, 'state.json'), 'file');

  const store = new JsonStateStore(join(dataDirectory, 'state.json'));
  await assert.rejects(store.initialize(), /symbolic link/i);

  const targetMode = (await stat(target)).mode & 0o777;
  assert.equal(targetMode, 0o644, 'linked target permissions must remain unchanged');
});

test('rejects a symbolic-link state directory', {
  skip: process.platform === 'win32'
}, async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'brightdesk-services-directory-link-'));
  t.after(() => rm(root, { recursive: true, force: true }));

  const realDirectory = join(root, 'real-data');
  await mkdir(realDirectory);
  const dataDirectoryLink = join(root, 'data-link');
  await symlink(realDirectory, dataDirectoryLink, 'dir');

  const store = new JsonStateStore(join(dataDirectoryLink, 'state.json'));
  await assert.rejects(store.initialize(), /symbolic link/i);
});


test('rejects a state file replaced by a different regular file between inspection and open', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'brightdesk-services-state-replacement-'));
  t.after(() => rm(directory, { recursive: true, force: true }));

  const statePath = join(directory, 'state.json');
  const displacedPath = join(directory, 'state-before-replacement.json');
  const replacementPath = join(directory, 'replacement.json');
  const validState = JSON.stringify({ schemaVersion: 1, devices: {}, documents: {} });
  await writeFile(statePath, validState, 'utf8');
  await writeFile(replacementPath, validState, 'utf8');

  let replaced = false;
  const store = new JsonStateStore(statePath, {
    openFile: async (filePath, flags) => {
      if (filePath === statePath && !replaced) {
        await rename(statePath, displacedPath);
        await rename(replacementPath, statePath);
        replaced = true;
      }
      return open(filePath, flags);
    }
  });

  await assert.rejects(store.initialize(), /state file changed during verification/i);
  assert.equal(replaced, true);
});
