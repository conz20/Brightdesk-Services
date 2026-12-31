import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HTTP_HEADERS_TIMEOUT_MS,
  HTTP_REQUEST_TIMEOUT_MS,
  HTTP_KEEP_ALIVE_TIMEOUT_MS,
  MAX_HTTP_HEADERS
} from '../src/constants.js';
import { createServicesServer } from '../src/server.js';

test('local Services HTTP server uses explicit bounded request and header limits', () => {
  const server = createServicesServer({
    store: { initialize: async () => {} },
    enrollmentSecret: 'synthetic-test-secret-with-at-least-32-bytes'
  });

  assert.equal(server.headersTimeout, HTTP_HEADERS_TIMEOUT_MS);
  assert.equal(server.requestTimeout, HTTP_REQUEST_TIMEOUT_MS);
  assert.equal(server.keepAliveTimeout, HTTP_KEEP_ALIVE_TIMEOUT_MS);
  assert.equal(server.maxHeadersCount, MAX_HTTP_HEADERS);
  assert.ok(server.headersTimeout < server.requestTimeout);
  assert.equal(server.listening, false);
});
