import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { HTTP_HEADERS_TIMEOUT_MS, HTTP_REQUEST_TIMEOUT_MS, HTTP_KEEP_ALIVE_TIMEOUT_MS, MAX_HTTP_HEADERS, MAX_BODY_BYTES, MAX_CIPHERTEXT_BYTES, PRODUCT_IDS, SERVICE_NAME, API_VERSION, isProductId } from './constants.js';
import { createDeviceToken, getBearerToken, hashToken, secureStringEqual } from './credentials.js';

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function sendJson(response, status, value) {
  const body = JSON.stringify(value);
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff'
  });
  response.end(body);
}

async function readJson(request) {
  const contentType = request.headers['content-type'] ?? '';
  const [mediaType, ...parameters] = contentType.split(';');
  const charsetParameters = parameters.filter((parameter) => /^\s*charset\s*=/i.test(parameter));
  const hasUnsupportedCharset = charsetParameters.length > 1 || charsetParameters.some(
    (parameter) => !/^\s*charset\s*=\s*(?:"utf-8"|utf-8)\s*$/i.test(parameter)
  );
  if (mediaType.trim().toLowerCase() !== 'application/json' || hasUnsupportedCharset) {
    request.resume();
    throw new HttpError(415, 'Content-Type must be application/json encoded as UTF-8.');
  }
  const declaredLength = Number(request.headers['content-length'] ?? 0);
  if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
    request.resume();
    throw new HttpError(413, 'Request body is too large.');
  }
  const chunks = [];
  let totalBytes = 0;
  for await (const chunk of request) {
    totalBytes += chunk.length;
    if (totalBytes > MAX_BODY_BYTES) throw new HttpError(413, 'Request body is too large.');
    chunks.push(chunk);
  }
  try {
    const decoded = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks));
    const value = JSON.parse(decoded);
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      throw new Error('A JSON object is required.');
    }
    return value;
  } catch {
    throw new HttpError(400, 'Request body must be a valid JSON object.');
  }
}

function getPathSegments(request) {
  try {
    return new URL(request.url, 'http://localhost').pathname.split('/').filter(Boolean).map(decodeURIComponent);
  } catch {
    throw new HttpError(400, 'Request path is invalid.');
  }
}

function publicDevice(device) {
  return {
    id: device.id,
    name: device.name,
    products: device.products,
    workspaceId: device.workspaceId,
    createdAt: device.createdAt,
    revokedAt: device.revokedAt
  };
}

function validateProducts(products) {
  if (!Array.isArray(products) || products.length < 1 || products.length > PRODUCT_IDS.length) {
    throw new HttpError(400, 'Select between one and ten Brightdesk products.');
  }
  if (products.some((product) => !isProductId(product)) || new Set(products).size !== products.length) {
    throw new HttpError(400, 'Products must be unique supported Brightdesk product identifiers.');
  }
  return [...products].sort();
}

function parseCiphertext(value) {
  if (typeof value !== 'string' || value.length === 0 || value.length > Math.ceil(MAX_CIPHERTEXT_BYTES * 4 / 3) + 4) {
    throw new HttpError(400, 'Ciphertext must be a non-empty base64 value within the size limit.');
  }
  if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) {
    throw new HttpError(400, 'Ciphertext must use canonical base64 encoding.');
  }
  const decoded = Buffer.from(value, 'base64');
  if (decoded.length === 0 || decoded.length > MAX_CIPHERTEXT_BYTES || decoded.toString('base64') !== value) {
    throw new HttpError(400, 'Ciphertext is empty, oversized or not canonical base64.');
  }
  return value;
}

function validateDocumentId(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9._:-]{1,128}$/.test(value) || value === '.' || value === '..') {
    throw new HttpError(400, 'Document identifier is invalid.');
  }
  return value;
}

function createSyncDocumentKey(workspaceId, productId, documentId) {
  // Keep existing keys for ordinary identifiers, but encode a tuple whenever
  // an identifier contains the separator so different scopes cannot collide.
  if (workspaceId.includes(':') || documentId.includes(':')) {
    return JSON.stringify([workspaceId, productId, documentId]);
  }
  return workspaceId + ':' + productId + ':' + documentId;
}

export function createServicesServer({ store, enrollmentSecret }) {
  if (!store || typeof store.initialize !== 'function') throw new TypeError('A Brightdesk Services state store is required.');
  if (typeof enrollmentSecret !== 'string' || Buffer.byteLength(enrollmentSecret) < 32) {
    throw new Error('BRIGHTDESK_SERVICES_ENROLLMENT_SECRET must contain at least 32 bytes.');
  }

  const server = createServer(async (request, response) => {
    try {
      const segments = getPathSegments(request);
      const method = request.method ?? 'GET';

      if (method === 'GET' && segments.length === 1 && segments[0] === 'health') {
        return sendJson(response, 200, { status: 'ok', service: SERVICE_NAME, apiVersion: API_VERSION });
      }

      if (method === 'GET' && segments.length === 2 && segments[0] === 'v1' && segments[1] === 'devices') {
        if (!secureStringEqual(getBearerToken(request), enrollmentSecret)) throw new HttpError(401, 'Administrator credentials are invalid.');
        const devices = await store.listDevices();
        return sendJson(response, 200, { devices: devices.map(publicDevice) });
      }

      if (method === 'POST' && segments.length === 3 && segments[0] === 'v1' && segments[1] === 'devices' && segments[2] === 'enroll') {
        const suppliedSecret = getBearerToken(request);
        if (!secureStringEqual(suppliedSecret, enrollmentSecret)) throw new HttpError(401, 'Administrator credentials are invalid.');
        const body = await readJson(request);
        if (typeof body.name !== 'string' || body.name.trim().length < 1 || body.name.trim().length > 80) {
          throw new HttpError(400, 'Device name must contain between 1 and 80 characters.');
        }
        const products = validateProducts(body.products);
        let workspaceId = 'default';
        if (Object.hasOwn(body, 'workspaceId')) {
          if (typeof body.workspaceId !== 'string') {
            throw new HttpError(400, 'workspaceId must be a string when provided.');
          }
          workspaceId = body.workspaceId.trim();
        }
        if (!/^[A-Za-z0-9._:-]{1,64}$/.test(workspaceId) || workspaceId === '.' || workspaceId === '..') {
          throw new HttpError(400, 'workspaceId must be 1 to 64 safe characters.');
        }
        const deviceToken = createDeviceToken();
        const device = {
          id: 'dev_' + randomBytes(12).toString('hex'),
          name: body.name.trim(),
          products,
          workspaceId,
          tokenHash: hashToken(deviceToken),
          createdAt: new Date().toISOString(),
          revokedAt: null
        };
        await store.createDevice(device);
        return sendJson(response, 201, { device: publicDevice(device), deviceToken });
      }

      if (method === 'POST' && segments.length === 4 && segments[0] === 'v1' && segments[1] === 'devices' && segments[3] === 'revoke') {
        if (!secureStringEqual(getBearerToken(request), enrollmentSecret)) throw new HttpError(401, 'Administrator credentials are invalid.');
        const revoked = await store.revokeDevice(segments[2]);
        if (!revoked) throw new HttpError(404, 'Device was not found.');
        return sendJson(response, 200, { device: revoked });
      }

      if (method === 'GET' && segments.length === 3 && segments[0] === 'v1' && segments[1] === 'devices' && segments[2] === 'me') {
        const token = getBearerToken(request);
        if (!token) throw new HttpError(401, 'A valid device token is required.');
        const device = await store.findDeviceByToken(token);
        if (!device) throw new HttpError(401, 'A valid device token is required.');
        return sendJson(response, 200, { device: publicDevice(device) });
      }

      if (segments.length === 4 && segments[0] === 'v1' && segments[1] === 'sync' && ['GET', 'PUT'].includes(method)) {
        const [, , productId, rawDocumentId] = segments;
        if (!isProductId(productId)) throw new HttpError(404, 'Brightdesk product was not found.');
        const documentId = validateDocumentId(rawDocumentId);
        const token = getBearerToken(request);
        if (!token) throw new HttpError(401, 'A valid device token is required.');
        const device = await store.findDeviceByToken(token);
        if (!device) throw new HttpError(401, 'A valid device token is required.');
        if (!device.products.includes(productId)) throw new HttpError(403, 'This device is not permitted to access that product.');
        const documentKey = createSyncDocumentKey(device.workspaceId, productId, documentId);

        if (method === 'GET') {
          const document = await store.getSyncDocument(documentKey);
          if (!document) throw new HttpError(404, 'Sync document was not found.');
          return sendJson(response, 200, document);
        }

        const body = await readJson(request);
        if (!Number.isSafeInteger(body.expectedRevision) || body.expectedRevision < 0) {
          throw new HttpError(400, 'expectedRevision must be a non-negative integer.');
        }
        const ciphertext = parseCiphertext(body.ciphertext);
        const result = await store.putSyncDocument({
          documentKey,
          expectedRevision: body.expectedRevision,
          ciphertext,
          writerDeviceId: device.id
        });
        if (result.conflict) {
          return sendJson(response, 409, { error: 'revision_conflict', currentRevision: result.currentRevision });
        }
        return sendJson(response, 200, result.document);
      }

      throw new HttpError(404, 'Endpoint was not found.');
    } catch (error) {
      const status = error instanceof HttpError ? error.status : 500;
      const message = status === 500 ? 'An internal service error occurred.' : error.message;
      if (!response.headersSent) sendJson(response, status, { error: message });
      else response.destroy();
    }
  });
  server.headersTimeout = HTTP_HEADERS_TIMEOUT_MS;
  server.requestTimeout = HTTP_REQUEST_TIMEOUT_MS;
  server.keepAliveTimeout = HTTP_KEEP_ALIVE_TIMEOUT_MS;
  server.maxHeadersCount = MAX_HTTP_HEADERS;
  return server;
}
