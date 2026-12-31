import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer, request as httpRequest } from 'node:http';
import { once } from 'node:events';
import { closeServerGracefully, DEFAULT_SHUTDOWN_TIMEOUT_MS } from '../src/shutdown.js';

async function listen(server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return 'http://127.0.0.1:' + server.address().port;
}

test('Services graceful shutdown defaults to a bounded five-second window', () => {
  assert.equal(DEFAULT_SHUTDOWN_TIMEOUT_MS, 5_000);
});

test('graceful shutdown lets an active request finish before the deadline', async (t) => {
  const server = createServer((_request, response) => {
    setTimeout(() => response.end('finished'), 15);
  });
  const baseUrl = await listen(server);
  t.after(() => {
    if (server.listening) server.closeAllConnections();
  });

  const handled = once(server, 'request');
  const responsePromise = new Promise((resolve, reject) => {
    const request = httpRequest(baseUrl, (response) => {
      const chunks = [];
      response.on('data', chunk => chunks.push(chunk));
      response.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
      response.on('error', reject);
    });
    request.on('error', reject);
    request.end();
  });
  await handled;

  const shutdown = closeServerGracefully(server, { timeoutMs: 1_000 });
  assert.equal(await responsePromise, 'finished');
  await shutdown;
  assert.equal(server.listening, false);
});

test('graceful shutdown force-closes a request that never finishes', async (t) => {
  const server = createServer((_request, response) => {
    response.writeHead(200, { 'content-type': 'text/plain' });
    response.write('waiting');
  });
  const baseUrl = await listen(server);
  t.after(() => {
    if (server.listening) server.closeAllConnections();
  });

  const handled = once(server, 'request');
  const responseClosed = new Promise(resolve => {
    const request = httpRequest(baseUrl, (response) => {
      response.once('close', resolve);
      response.once('error', resolve);
      response.resume();
    });
    request.once('error', resolve);
    request.end();
  });
  await handled;

  const startedAt = Date.now();
  await closeServerGracefully(server, { timeoutMs: 25 });
  await responseClosed;
  assert.equal(server.listening, false);
  assert.ok(Date.now() - startedAt < 1_000, 'shutdown must not wait for the HTTP request timeout');
});

test('graceful shutdown rejects unsupported server objects and unsafe timeout values', () => {
  assert.throws(() => closeServerGracefully(null), /HTTP server is required/);
  const server = createServer();
  assert.throws(() => closeServerGracefully(server, { timeoutMs: -1 }), /timeout must be an integer/);
  assert.throws(() => closeServerGracefully(server, { timeoutMs: 60_001 }), /timeout must be an integer/);
});
