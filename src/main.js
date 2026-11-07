import { resolve } from 'node:path';
import { JsonStateStore } from './store.js';
import { createServicesServer } from './server.js';

const enrollmentSecret = process.env.BRIGHTDESK_SERVICES_ENROLLMENT_SECRET;
const host = process.env.BRIGHTDESK_SERVICES_HOST ?? '127.0.0.1';
const port = Number(process.env.BRIGHTDESK_SERVICES_PORT ?? 12345);
const dataDirectory = resolve(process.env.BRIGHTDESK_SERVICES_DATA_DIR ?? './data');

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('BRIGHTDESK_SERVICES_PORT must be a valid TCP port.');
}

if (host !== '127.0.0.1' && host !== '::1' && process.env.BRIGHTDESK_SERVICES_REMOTE_DEPLOYMENT !== 'acknowledged') {
  throw new Error('Remote binding requires BRIGHTDESK_SERVICES_REMOTE_DEPLOYMENT=acknowledged and a trusted TLS reverse proxy.');
}

const store = new JsonStateStore(resolve(dataDirectory, 'state.json'));
await store.initialize();
const server = createServicesServer({ store, enrollmentSecret });

server.listen(port, host, () => {
  process.stdout.write('Brightdesk Services listening on http://' + host + ':' + port + '\n');
  process.stdout.write('Device and sync payloads are never logged. Protect the data directory and administrator secret.\n');
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => server.close(() => process.exit(0)));
}
