export const SERVICE_NAME = 'brightdesk-services';
export const API_VERSION = 'v1';
export const MAX_BODY_BYTES = 1024 * 1024;
export const MAX_CIPHERTEXT_BYTES = 768 * 1024;
export const HTTP_HEADERS_TIMEOUT_MS = 15_000;
export const HTTP_REQUEST_TIMEOUT_MS = 60_000;
export const HTTP_KEEP_ALIVE_TIMEOUT_MS = 5_000;
export const MAX_HTTP_HEADERS = 32;

export const PRODUCT_IDS = Object.freeze([
  'pages', 'sheets', 'decks', 'notes', 'database',
  'forms', 'lists', 'planner', 'to-do', 'workspace'
]);

export function isProductId(value) {
  return PRODUCT_IDS.includes(value);
}

export function isLoopbackHost(host) {
  return host === '127.0.0.1' || host === '::1';
}
