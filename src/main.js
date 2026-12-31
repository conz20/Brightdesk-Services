import { resolve } from 'node:path';
import { isLoopbackHost } from './constants.js';
import { JsonStateStore } from './store.js';
import { createServicesServer } from './server.js';
import { closeServerGracefully } from './shutdown.js';

const enrollmentSecret = process.env.BRIGHTDESK_SERVICES_ENROLLMENT_SECRET;
const host = process.env.BRIGHTDESK_SERVICES_HOST ?? '127.0.0.1';
const port = Number(process.env.BRIGHTDESK_SERVICES_PORT ?? 12345);
const dataDirectory = resolve(process.env.BRIGHTDESK_SERVICES_DATA_DIR ?? './data');

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('BRIGHTDESK_SERVICES_PORT must be a valid TCP port.');
}

if (!isLoopbackHost(host)) {
  throw new Error('Brightdesk Services is a loopback-only owner-operated experiment; remote binding is not supported.');
}

const store = new JsonStateStore(resolve(dataDirectory, 'state.json'));
await store.initialize();
const server = createServicesServer({ store, enrollmentSecret });

server.listen(port, host, () => {
  process.stdout.write('Brightdesk Services listening on http://' + host + ':' + port + '\n');
  process.stdout.write('Device and sync payloads are never logged. Protect the data directory and administrator secret.\n');
});

let shuttingDown = false;
async function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  process.stdout.write('Brightdesk Services is stopping; active requests have up to five seconds to finish.\\n');
  try {
    await closeServerGracefully(server);
    process.exit(0);
  } catch (error) {
    process.stderr.write('Brightdesk Services could not complete a clean shutdown: ' + error.message + '\\n');
    process.exit(1);
  }
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => { void shutdown(); });
}
