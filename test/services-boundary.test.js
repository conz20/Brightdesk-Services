import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { isLoopbackHost } from '../src/constants.js';

test('Services only permits IPv4 and IPv6 loopback bind addresses', () => {
  assert.equal(isLoopbackHost('127.0.0.1'), true);
  assert.equal(isLoopbackHost('::1'), true);
  for (const host of ['0.0.0.0', '::', 'localhost', '192.168.1.20', '203.0.113.10']) {
    assert.equal(isLoopbackHost(host), false, host);
  }
});

test('the production entry point rejects remote binding without an override', async () => {
  const main = await readFile(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.match(main, /isLoopbackHost\(host\)/);
  assert.match(main, /loopback-only/i);
  assert.doesNotMatch(main, /BRIGHTDESK_SERVICES_REMOTE_DEPLOYMENT/);
});

test('Services is explicitly an owner-operated experiment, not a customer feature', async () => {
  const readme = await readFile(new URL('../README.md', import.meta.url), 'utf8');
  assert.match(readme, /owner-operated/i);
  assert.match(readme, /not approved for customer use/i);
  assert.match(readme, /must not be connected to the Suite or product clients/i);
  assert.match(readme, /must not be presented as customer synchronisation/i);
});

test('Services CI executes self-hosted jobs only for the repository owner', async () => {
  const workflow = await readFile(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8');
  assert.match(workflow, /if:\\s*github\\.actor\\s*==\\s*github\\.repository_owner/);
  assert.doesNotMatch(workflow, /connormolloy12/);
});

test('Services CI stays on the private runner with read-only repository access', async () => {
  const workflow = await readFile(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8');
  assert.match(workflow, /runs-on:\s*\[self-hosted,\s*macOS,\s*ARM64\]/);
  assert.match(workflow, /permissions:\s*\n\s+contents:\s*read/);
  assert.doesNotMatch(workflow, /ubuntu-latest|windows-latest|macos-latest|workflow_dispatch/);
});


test('architecture and security guidance do not approve remote deployment or customer sync', async () => {
  const architecture = await readFile(new URL('../docs/ARCHITECTURE.md', import.meta.url), 'utf8');
  const security = await readFile(new URL('../docs/SECURITY.md', import.meta.url), 'utf8');
  assert.match(architecture, /Remote deployment is not supported/i);
  assert.match(security, /Remote\/LAN deployment is intentionally unsupported/i);
  assert.doesNotMatch(security, /remote deployments must use a trusted TLS reverse proxy/i);
});
