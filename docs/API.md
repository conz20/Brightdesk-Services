# Brightdesk Services API v1

**Local test API only:** this API is restricted to loopback-only owner-operated experiments. It is not approved for customer use, must not be integrated into customer clients, and must never receive real customer documents or data. The opaque payload endpoints are test fixtures for device-scoping and revision behavior, not a customer sync feature.

**Permanent customer boundary:** Brightdesk is free forever and has no subscriptions or paid tiers. This API has no user registration, customer login, passwords, profiles, account recovery, billing or customer identity endpoints. Device tokens identify enrolled devices only. The administrator secret is an operator credential for managing the optional service, not a Brightdesk user login. JSON request bodies must use the application/json media type and UTF-8 encoding; an explicit charset parameter is accepted only when it declares UTF-8. Malformed UTF-8, lookalike media types and unsupported charsets are rejected. The service sets Cache-Control: no-store and X-Content-Type-Options: nosniff. Request bodies are limited to 1 MiB, including streamed or chunked requests without a Content-Length header; sync ciphertext is limited to 768 KiB decoded.

## Health

GET /health — public liveness response.

~~~json
{"status":"ok","service":"brightdesk-services","apiVersion":"v1"}
~~~

## Administrator authentication

Administrator routes require Authorization: Bearer <BRIGHTDESK_SERVICES_ENROLLMENT_SECRET>. Use a unique secret of at least 32 bytes. Generate and store it outside the repository. Do not place it in product clients.

### Enrol a device

POST /v1/devices/enroll

~~~json
{
  "name": "My Mac",
  "workspaceId": "personal",
  "products": ["pages", "notes", "workspace"]
}
~~~

workspaceId is optional and defaults to default. Product IDs must be unique and drawn from the ten supported products. On success, the service returns 201 with device metadata and a new device token. The token is returned once. Only its SHA-256 hash is persisted.

### List devices

GET /v1/devices — returns enrolled device metadata. Requires the administrator secret. Token hashes and raw tokens are never returned.

### Revoke a device

POST /v1/devices/{deviceId}/revoke — marks the device revoked. Its token is rejected on subsequent requests.

## Device authentication

Device endpoints require Authorization: Bearer <deviceToken>.

GET /v1/devices/me returns the authenticated device metadata and granted product scopes.

## Local test-only opaque payloads

These endpoints are retained only to exercise product-scope checks and optimistic revision behavior with synthetic data on the same machine. They are not a customer file-sync feature. Do not send customer documents or real customer data to them.


GET /v1/sync/{productId}/{documentId} reads the current opaque payload. A missing document returns 404.

PUT /v1/sync/{productId}/{documentId} writes a new revision:

~~~json
{
  "expectedRevision": 0,
  "ciphertext": "<base64-encoded-client-encrypted-payload>"
}
~~~

New documents start at revision 1. The caller must provide the revision it last read. When the current revision differs, the service returns 409 with {"error":"revision_conflict","currentRevision":N}. The service does not decrypt or verify the cryptographic strength of the payload; encryption and integrity protection must happen client-side.

Sync document IDs are limited to 1–128 safe ASCII characters. Workspace, product and document ID form the storage partition key.

## Error responses

Errors use {"error":"message"} with suitable HTTP status codes: 400 invalid request; 401 missing or invalid credentials; 403 product scope denied; 404 unknown endpoint/product/document; 409 revision conflict; 413 request too large; 415 unsupported content type; 500 unexpected service error.
