# Security baseline and remaining work

## Implemented in the initial foundation

- Administrator enrolment secret must be at least 32 bytes.
- Device tokens use 256 bits of random entropy and are returned only at enrolment.
- Only SHA-256 hashes of device tokens are persisted.
- Credential string comparisons use constant-time digest comparison.
- Device tokens are scoped to explicit Brightdesk product IDs and a workspace.
- Revoked tokens are rejected on the next request.
- Local synthetic test-payload writes use expected revisions to exercise conflict behavior; this is not customer document synchronization.
- The server stores opaque sync payloads and does not log tokens or payload contents.
- Request and ciphertext sizes are bounded; sync document identifiers are validated.
- The service binds only to loopback; non-loopback, LAN and public binding are rejected.
- On POSIX systems, the state directory is restricted to owner-only mode `0700`, and the state file is restricted to owner read/write mode `0600` on startup and when newly created. Windows does not provide these POSIX permission-bit semantics.
- On startup, the state store validates the exact version-1 structure and every nested device/document record. It rejects mismatched device map IDs, unsupported product scopes, invalid token hashes/timestamps, malformed or oversized base64 payloads, documents that reference unknown writer devices, and document keys that do not match the writer device's workspace and product grants. Both the delimiter form and canonical JSON-tuple form for colon-containing identifiers are validated before serving requests.

## Not yet implemented or verified

- Client-side authenticated encryption, key derivation, key exchange, rotation and recovery.
- No user/account identity system is planned. Brightdesk must not add user accounts, sign-in, email/password registration, or account recovery. Future security work applies to optional device pairing and the service-operator secret only.
- Remote/LAN deployment is intentionally unsupported by this experiment; there is no remote TLS or reverse-proxy deployment path.
- Distributed rate limiting, abuse protection, audit log retention and alerting.
- Database migrations, multi-process concurrency, backup/restore and disaster recovery.
- Data retention, export, deletion and privacy request workflows.
- Formal threat modelling, independent security review and penetration testing.

## Deployment rules

- Keep the service bound to 127.0.0.1 or ::1 only. Startup rejects non-loopback, LAN and public bind addresses.
- Do not expose this experimental HTTP listener through a reverse proxy or customer network.
- Keep the administrator secret in the deployment secret store or environment; never commit it.
- Protect the local test data directory. Store synthetic test payloads only; the current JSON state store is not encrypted at rest.
- Use separate workspace identifiers for separate data groups. Workspace identifiers are data-separation labels only; they do not identify a person or create an account/tenant model.
- Treat this implementation as an early development foundation, not a production security certification.


## Customer connectivity and identity prohibition

Customer-facing Brightdesk software is free forever, requires no accounts, passwords or profiles, and must remain fully usable offline. The only permitted customer-runtime internet traffic is official Suite and individual-product update checking, downloading and installation. Do not introduce customer sync, remote storage, remote AI providers, telemetry, analytics, crash reporting, advertising or other online services. The service API in this repository is not approved for customer use or product integration; its administrator secret is an owner/developer operations control only, never a customer credential or login.
