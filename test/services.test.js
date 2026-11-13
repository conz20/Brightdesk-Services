import test from 'node:test';
import assert from 'node:assert/strict';
import { request as httpRequest } from 'node:http';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MAX_BODY_BYTES } from '../src/constants.js';
import { createServicesServer } from '../src/server.js';
import { JsonStateStore } from '../src/store.js';

const ADMIN_SECRET = 'test-enrollment-secret-with-at-least-32-bytes';

async function withServer(t, options = {}) {
  const dataDir = await mkdtemp(join(tmpdir(), 'brightdesk-services-'));
  const store = new JsonStateStore(join(dataDir, 'state.json'));
  await store.initialize();
  const server = createServicesServer({ store, enrollmentSecret: ADMIN_SECRET, ...options });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    await rm(dataDir, { recursive: true, force: true });
  });
  return { baseUrl: 'http://127.0.0.1:' + server.address().port, store, dataDir };
}

async function enroll(baseUrl, products = ['pages', 'sheets'], workspaceId = 'default') {
  const response = await fetch(baseUrl + '/v1/devices/enroll', {
    method: 'POST',
    headers: { authorization: 'Bearer ' + ADMIN_SECRET, 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'Test MacBook', products, workspaceId })
  });
  return { response, body: await response.json() };
}

test('health endpoint reports service and API version', async (t) => {
  const { baseUrl } = await withServer(t);
  const response = await fetch(baseUrl + '/health');
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: 'ok', service: 'brightdesk-services', apiVersion: 'v1' });
});

test('device enrolment requires the administrator secret', async (t) => {
  const { baseUrl } = await withServer(t);
  const response = await fetch(baseUrl + '/v1/devices/enroll', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: 'Untrusted device', products: ['pages'] })
  });
  assert.equal(response.status, 401);
});

test('enrolment returns a one-time token and persists only its hash', async (t) => {
  const { baseUrl, dataDir } = await withServer(t);
  const { response, body } = await enroll(baseUrl);
  assert.equal(response.status, 201);
  assert.match(body.device.id, /^dev_[a-f0-9]{24}$/);
  assert.match(body.deviceToken, /^[A-Za-z0-9_-]{40,}$/);
  assert.deepEqual(body.device.products, ['pages', 'sheets']);
  const persisted = await readFile(join(dataDir, 'state.json'), 'utf8');
  assert.equal(persisted.includes(body.deviceToken), false);
  assert.match(persisted, /tokenHash/);
});

test('device token is scoped to the products granted at enrolment', async (t) => {
  const { baseUrl } = await withServer(t);
  const { body } = await enroll(baseUrl, ['pages']);
  const allowed = await fetch(baseUrl + '/v1/sync/pages/document-1', {
    headers: { authorization: 'Bearer ' + body.deviceToken }
  });
  const denied = await fetch(baseUrl + '/v1/sync/sheets/document-1', {
    headers: { authorization: 'Bearer ' + body.deviceToken }
  });
  assert.equal(allowed.status, 404);
  assert.equal(denied.status, 403);
});

test('opaque sync payloads support revision checks and conflict responses', async (t) => {
  const { baseUrl } = await withServer(t);
  const { body: enrolled } = await enroll(baseUrl, ['pages']);
  const headers = { authorization: 'Bearer ' + enrolled.deviceToken, 'content-type': 'application/json' };
  const first = await fetch(baseUrl + '/v1/sync/pages/document-1', {
    method: 'PUT', headers, body: JSON.stringify({ expectedRevision: 0, ciphertext: Buffer.from('opaque-encrypted-document').toString('base64') })
  });
  assert.equal(first.status, 200);
  assert.equal((await first.json()).revision, 1);
  const conflict = await fetch(baseUrl + '/v1/sync/pages/document-1', {
    method: 'PUT', headers, body: JSON.stringify({ expectedRevision: 0, ciphertext: Buffer.from('stale-write').toString('base64') })
  });
  assert.equal(conflict.status, 409);
  assert.equal((await conflict.json()).currentRevision, 1);
  const loaded = await fetch(baseUrl + '/v1/sync/pages/document-1', {
    headers: { authorization: 'Bearer ' + enrolled.deviceToken }
  });
  assert.equal(loaded.status, 200);
  assert.equal((await loaded.json()).ciphertext, Buffer.from('opaque-encrypted-document').toString('base64'));
});

test('revoked device tokens stop working immediately', async (t) => {
  const { baseUrl } = await withServer(t);
  const { body: enrolled } = await enroll(baseUrl, ['pages']);
  const revoked = await fetch(baseUrl + '/v1/devices/' + enrolled.device.id + '/revoke', {
    method: 'POST', headers: { authorization: 'Bearer ' + ADMIN_SECRET }
  });
  assert.equal(revoked.status, 200);
  const denied = await fetch(baseUrl + '/v1/devices/me', {
    headers: { authorization: 'Bearer ' + enrolled.deviceToken }
  });
  assert.equal(denied.status, 401);
});

test('revocation rejects inherited property names without mutating prototypes', async (t) => {
  const { baseUrl } = await withServer(t);
  const previousDescriptor = Object.getOwnPropertyDescriptor(Object.prototype, 'revokedAt');

  try {
    const response = await fetch(baseUrl + '/v1/devices/__proto__/revoke', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + ADMIN_SECRET }
    });
    assert.equal(response.status, 404);
    assert.deepEqual(Object.getOwnPropertyDescriptor(Object.prototype, 'revokedAt'), previousDescriptor);
  } finally {
    if (previousDescriptor) Object.defineProperty(Object.prototype, 'revokedAt', previousDescriptor);
    else delete Object.prototype.revokedAt;
  }
});

test('JSON endpoints reject lookalike media types and non-UTF-8 charsets', async (t) => {
  const { baseUrl } = await withServer(t);
  const unsupportedTypes = [
    'application/jsonp',
    'application/jsonx',
    'text/json',
    'application/json; charset=utf-16'
  ];

  for (const contentType of unsupportedTypes) {
    const response = await fetch(baseUrl + '/v1/devices/enroll', {
      method: 'POST',
      headers: {
        authorization: 'Bearer ' + ADMIN_SECRET,
        'content-type': contentType
      },
      body: JSON.stringify({ name: 'Test device', products: ['pages'] })
    });
    assert.equal(response.status, 415, contentType);
  }
});

test('JSON endpoints accept a declared UTF-8 charset', async (t) => {
  const { baseUrl } = await withServer(t);
  const response = await fetch(baseUrl + '/v1/devices/enroll', {
    method: 'POST',
    headers: {
      authorization: 'Bearer ' + ADMIN_SECRET,
      'content-type': 'Application/JSON; charset="UTF-8"'
    },
    body: JSON.stringify({ name: 'UTF-8 device', products: ['pages'] })
  });

  assert.equal(response.status, 201);
});

test('chunked JSON requests enforce the body size limit without Content-Length', async (t) => {
  const { baseUrl } = await withServer(t);
  const body = Buffer.concat([
    Buffer.from('{"name":"'),
    Buffer.alloc(MAX_BODY_BYTES, 0x61),
    Buffer.from('","products":["pages"]}')
  ]);

  const response = await new Promise((resolve, reject) => {
    const request = httpRequest(baseUrl + '/v1/devices/enroll', {
      method: 'POST',
      headers: {
        authorization: 'Bearer ' + ADMIN_SECRET,
        'content-type': 'application/json'
      }
    }, (incoming) => {
      const chunks = [];
      incoming.on('data', (chunk) => chunks.push(chunk));
      incoming.on('end', () => resolve({
        statusCode: incoming.statusCode,
        body: Buffer.concat(chunks).toString('utf8')
      }));
    });

    request.on('error', reject);
    request.write(body.subarray(0, Math.floor(body.length / 2)));
    request.end(body.subarray(Math.floor(body.length / 2)));
  });

  assert.equal(response.statusCode, 413);
});

test('JSON endpoints reject invalid UTF-8 request bodies', async (t) => {
  const { baseUrl } = await withServer(t);
  const body = Buffer.concat([
    Buffer.from('{"name":"Device '),
    Buffer.from([0xff]),
    Buffer.from('","products":["pages"]}')
  ]);

  const response = await fetch(baseUrl + '/v1/devices/enroll', {
    method: 'POST',
    headers: {
      authorization: 'Bearer ' + ADMIN_SECRET,
      'content-type': 'application/json'
    },
    body
  });

  assert.equal(response.status, 400);
});
 
test('sync rejects malformed ciphertext and unsupported product names', async (t) => {
  const { baseUrl } = await withServer(t);
  const { body: enrolled } = await enroll(baseUrl, ['pages']);
  const invalid = await fetch(baseUrl + '/v1/sync/pages/document-1', {
    method: 'PUT', headers: { authorization: 'Bearer ' + enrolled.deviceToken, 'content-type': 'application/json' },
    body: JSON.stringify({ expectedRevision: 0, ciphertext: 'not-base64!' })
  });
  assert.equal(invalid.status, 400);
  const unknown = await fetch(baseUrl + '/v1/sync/outlook/document-1', {
    headers: { authorization: 'Bearer ' + enrolled.deviceToken }
  });
  assert.equal(unknown.status, 404);
});

test('state survives store re-initialisation after a restart', async (t) => {
  const { baseUrl, dataDir } = await withServer(t);
  const { body: enrolled } = await enroll(baseUrl, ['notes']);
  const restartedStore = new JsonStateStore(join(dataDir, 'state.json'));
  await restartedStore.initialize();
  const device = await restartedStore.findDeviceByToken(enrolled.deviceToken);
  assert.equal(device.id, enrolled.device.id);
});

test('workspace identifiers isolate sync documents between groups of devices', async (t) => {
  const { baseUrl } = await withServer(t);
  const { body: firstWorkspace } = await enroll(baseUrl, ['pages'], 'personal');
  const { body: secondWorkspace } = await enroll(baseUrl, ['pages'], 'family');
  const firstWrite = await fetch(baseUrl + '/v1/sync/pages/shared-note', {
    method: 'PUT',
    headers: { authorization: 'Bearer ' + firstWorkspace.deviceToken, 'content-type': 'application/json' },
    body: JSON.stringify({ expectedRevision: 0, ciphertext: Buffer.from('private-to-personal').toString('base64') })
  });
  assert.equal(firstWrite.status, 200);
  const crossWorkspaceRead = await fetch(baseUrl + '/v1/sync/pages/shared-note', {
    headers: { authorization: 'Bearer ' + secondWorkspace.deviceToken }
  });
  assert.equal(crossWorkspaceRead.status, 404);
});

test('concurrent writes with the same expected revision cannot overwrite one another', async (t) => {
  const { baseUrl } = await withServer(t);
  const { body: enrolled } = await enroll(baseUrl, ['notes']);
  const request = (value) => fetch(baseUrl + '/v1/sync/notes/concurrent-note', {
    method: 'PUT',
    headers: { authorization: 'Bearer ' + enrolled.deviceToken, 'content-type': 'application/json' },
    body: JSON.stringify({ expectedRevision: 0, ciphertext: Buffer.from(value).toString('base64') })
  });
  const responses = await Promise.all([request('write-one'), request('write-two')]);
  assert.deepEqual(responses.map((response) => response.status).sort(), [200, 409]);
});

test('administrator can list enrolled devices without exposing token hashes', async (t) => {
  const { baseUrl } = await withServer(t);
  await enroll(baseUrl, ['pages']);
  const response = await fetch(baseUrl + '/v1/devices', {
    headers: { authorization: 'Bearer ' + ADMIN_SECRET }
  });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.devices.length, 1);
  assert.equal(Object.hasOwn(body.devices[0], 'tokenHash'), false);
});


test('state initialisation rejects arrays instead of keyed device and document maps', async (t) => {
  const dataDir = await mkdtemp(join(tmpdir(), 'brightdesk-services-invalid-state-'));
  t.after(() => rm(dataDir, { recursive: true, force: true }));

  const invalidStates = [
    { name: 'device map', state: { schemaVersion: 1, devices: [], documents: {} } },
    { name: 'document map', state: { schemaVersion: 1, devices: {}, documents: [] } }
  ];

  for (const invalid of invalidStates) {
    await t.test(invalid.name, async () => {
      const statePath = join(dataDir, invalid.name.replaceAll(' ', '-') + '.json');
      await writeFile(statePath, JSON.stringify(invalid.state), 'utf8');
      const store = new JsonStateStore(statePath);
      await assert.rejects(
        store.initialize(),
        /unsupported or invalid format/
      );
    });
  }
});

test('workspace and product isolation survives colon-containing identifiers', async (t) => {
  const { baseUrl } = await withServer(t);
  const { body: notesDevice } = await enroll(baseUrl, ['notes'], 'personal:pages');
  const { body: pagesDevice } = await enroll(baseUrl, ['pages'], 'personal');

  const write = await fetch(baseUrl + '/v1/sync/notes/x', {
    method: 'PUT',
    headers: {
      authorization: 'Bearer ' + notesDevice.deviceToken,
      'content-type': 'application/json'
    },
    body: JSON.stringify({
      expectedRevision: 0,
      ciphertext: Buffer.from('private-notes-payload').toString('base64')
    })
  });
  assert.equal(write.status, 200);

  const crossScopeRead = await fetch(baseUrl + '/v1/sync/pages/notes%3Ax', {
    headers: { authorization: 'Bearer ' + pagesDevice.deviceToken }
  });
  assert.equal(crossScopeRead.status, 404);
});

test('enrolment rejects an explicitly invalid workspace ID instead of using the default workspace', async (t) => {
  const { baseUrl } = await withServer(t);
  const response = await fetch(baseUrl + '/v1/devices/enroll', {
    method: 'POST',
    headers: {
      authorization: 'Bearer ' + ADMIN_SECRET,
      'content-type': 'application/json'
    },
    body: JSON.stringify({
      name: 'Invalid workspace device',
      products: ['pages'],
      workspaceId: 123
    })
  });

  assert.equal(response.status, 400);
  const listed = await fetch(baseUrl + '/v1/devices', {
    headers: { authorization: 'Bearer ' + ADMIN_SECRET }
  });
  assert.deepEqual((await listed.json()).devices, []);
});

test('state initialisation rejects malformed nested device and document records', async (t) => {
  const deviceId = 'dev_111111111111111111111111';
  const anotherDeviceId = 'dev_222222222222222222222222';
  const timestamp = '2026-11-13T06:00:00.000Z';
  const device = {
    id: deviceId,
    name: 'Test device',
    products: ['pages'],
    workspaceId: 'default',
    tokenHash: 'a'.repeat(64),
    createdAt: timestamp,
    revokedAt: null
  };
  const document = {
    revision: 1,
    ciphertext: Buffer.from('synthetic opaque payload').toString('base64'),
    updatedAt: timestamp,
    writerDeviceId: deviceId
  };
  const validState = () => ({
    schemaVersion: 1,
    devices: { [deviceId]: { ...device } },
    documents: { 'default:pages:test-document': { ...document } }
  });
  const invalidCases = [
    {
      name: 'null device record',
      makeState: () => ({ ...validState(), devices: { [deviceId]: null } }),
      message: /invalid device record/i
    },
    {
      name: 'device ID that does not match its map key',
      makeState: () => ({ ...validState(), devices: { [deviceId]: { ...device, id: anotherDeviceId } } }),
      message: /device map key.*does not match/i
    },
    {
      name: 'null document record',
      makeState: () => ({ ...validState(), documents: { 'default:pages:test-document': null } }),
      message: /invalid document record/i
    },
    {
      name: 'non-canonical document ciphertext',
      makeState: () => ({
        ...validState(),
        documents: { 'default:pages:test-document': { ...document, ciphertext: 'not-base64!' } }
      }),
      message: /invalid document record/i
    },
    {
      name: 'document referring to an unknown device',
      makeState: () => ({
        ...validState(),
        documents: {
          'default:pages:test-document': { ...document, writerDeviceId: anotherDeviceId }
        }
      }),
      message: /unknown writer device/i
    },
    {
      name: 'unsupported product in an enrolled device record',
      makeState: () => ({ ...validState(), devices: { [deviceId]: { ...device, products: ['outlook'] } } }),
      message: /invalid device record/i
    }
  ];

  const directory = await mkdtemp(join(tmpdir(), 'brightdesk-services-state-validation-'));
  t.after(() => rm(directory, { recursive: true, force: true }));

  for (const scenario of invalidCases) {
    await t.test(scenario.name, async () => {
      const statePath = join(directory, scenario.name.replaceAll(/[^a-z0-9]+/gi, '-') + '.json');
      await writeFile(statePath, JSON.stringify(scenario.makeState()), 'utf8');
      const store = new JsonStateStore(statePath);
      await assert.rejects(store.initialize(), scenario.message);
    });
  }
});


test('state initialisation rejects sync documents outside their writer product and workspace scope', async (t) => {
  const deviceId = 'dev_333333333333333333333333';
  const timestamp = '2026-11-13T06:00:00.000Z';
  const device = {
    id: deviceId,
    name: 'Scoped test device',
    products: ['pages'],
    workspaceId: 'default',
    tokenHash: 'b'.repeat(64),
    createdAt: timestamp,
    revokedAt: null
  };
  const document = {
    revision: 1,
    ciphertext: Buffer.from('synthetic opaque payload').toString('base64'),
    updatedAt: timestamp,
    writerDeviceId: deviceId
  };
  const invalidCases = [
    { name: 'workspace mismatch', documentKey: 'other-workspace:pages:test-document' },
    { name: 'product mismatch', documentKey: 'default:sheets:test-document' },
    { name: 'malformed scope key', documentKey: 'not-a-sync-scope' }
  ];
  const directory = await mkdtemp(join(tmpdir(), 'brightdesk-services-document-scope-'));
  t.after(() => rm(directory, { recursive: true, force: true }));

  for (const scenario of invalidCases) {
    await t.test(scenario.name, async () => {
      const statePath = join(directory, scenario.name.replaceAll(' ', '-') + '.json');
      await writeFile(statePath, JSON.stringify({
        schemaVersion: 1,
        devices: { [deviceId]: device },
        documents: { [scenario.documentKey]: document }
      }), 'utf8');
      const store = new JsonStateStore(statePath);
      await assert.rejects(store.initialize(), /scope|invalid document record/i);
    });
  }
});

test('state initialisation accepts canonical tuple keys for colon-containing scope identifiers', async (t) => {
  const deviceId = 'dev_444444444444444444444444';
  const timestamp = '2026-11-13T06:00:00.000Z';
  const device = {
    id: deviceId,
    name: 'Tuple-scope test device',
    products: ['pages'],
    workspaceId: 'family:notes',
    tokenHash: 'c'.repeat(64),
    createdAt: timestamp,
    revokedAt: null
  };
  const document = {
    revision: 1,
    ciphertext: Buffer.from('synthetic opaque payload').toString('base64'),
    updatedAt: timestamp,
    writerDeviceId: deviceId
  };
  const documentKey = JSON.stringify(['family:notes', 'pages', 'document:one']);
  const directory = await mkdtemp(join(tmpdir(), 'brightdesk-services-document-tuple-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const statePath = join(directory, 'state.json');
  await writeFile(statePath, JSON.stringify({
    schemaVersion: 1,
    devices: { [deviceId]: device },
    documents: { [documentKey]: document }
  }), 'utf8');

  const store = new JsonStateStore(statePath);
  await store.initialize();
  assert.deepEqual(await store.getSyncDocument(documentKey), document);
});
