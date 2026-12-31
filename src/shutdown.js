const DEFAULT_SHUTDOWN_TIMEOUT_MS = 5_000;

export function closeServerGracefully(server, { timeoutMs = DEFAULT_SHUTDOWN_TIMEOUT_MS } = {}) {
  if (!server || typeof server.close !== 'function') {
    throw new TypeError('A Node.js HTTP server is required.');
  }
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 0 || timeoutMs > 60_000) {
    throw new RangeError('Shutdown timeout must be an integer from 0 to 60000 milliseconds.');
  }
  if (typeof server.closeAllConnections !== 'function') {
    throw new Error('This Node.js runtime does not support bounded HTTP connection shutdown.');
  }

  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(forceTimer);
      if (error) reject(error);
      else resolve();
    };

    const forceTimer = setTimeout(() => {
      // server.close() stops new connections. Idle connections are closed by
      // Node; this closes only the remaining active HTTP connections at the
      // end of the grace period so shutdown cannot wait forever.
      server.closeAllConnections();
    }, timeoutMs);
    forceTimer.unref?.();

    server.close(finish);
    server.closeIdleConnections?.();
  });
}

export { DEFAULT_SHUTDOWN_TIMEOUT_MS };
