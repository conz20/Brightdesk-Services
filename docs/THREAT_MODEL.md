# Brightdesk Services threat model

**Status:** Initial engineering analysis for a loopback-only experiment. This document is not a security certification, production approval, or permission to connect Services to customer products.

**Scope:** The current owner-operated Node.js service, its HTTP listener, device-enrolment secret, device tokens, JSON state file and synthetic opaque-payload test API.

## 1. Purpose and hard boundaries

Brightdesk Services is an optional engineering experiment. It is not a customer product, hosted Brightdesk cloud, customer storage service, or product dependency.

The current listener must bind only to `127.0.0.1` or `::1`. LAN, remote and public binding are unsupported. Do not put the listener behind a reverse proxy or expose it to another device.

Only synthetic test payloads may be used. The API's field named `ciphertext` is opaque base64 input supplied by a caller; Services does not encrypt it, authenticate it cryptographically, manage its keys, or prove that it is ciphertext. Never send real customer documents or personal data.

Brightdesk customer products remain account-free and usable offline. This service must not introduce customer accounts, sign-in, customer sync, remote storage, telemetry, analytics, advertising, crash reporting, or any customer runtime dependency.

## 2. System boundary and assets

The system under review consists of:

- One Node.js process, started by its local owner/operator.
- An HTTP listener restricted to loopback.
- An administrator enrolment secret supplied through the process environment.
- Random device tokens returned once during device enrolment.
- SHA-256 hashes of device tokens stored in the local JSON state file.
- Device metadata, product grants, workspace labels and revocation timestamps.
- Synthetic opaque payloads and their revision/writer metadata.
- A local state directory and its filesystem permissions.

The principal assets are the administrator secret, active device tokens, device/product/workspace authorization records, state-file integrity, and synthetic test payloads. Device tokens identify a test device, not a person or customer.

## 3. Trust boundaries and assumptions

**Local host boundary:** Loopback binding prevents direct access over the network interface, but it does not protect the service from malicious software or another hostile process already running as the same user or with greater local privileges.

**Process boundary:** The process environment and memory are trusted to the extent that the local operating-system account is trusted. A process with sufficient local access may be able to read the administrator secret, device tokens, or data in memory.

**Filesystem boundary:** The state directory is local and owner-operated. POSIX permission bits reduce access by other local users, but are not a substitute for encryption or protection against a compromised owner account.

**CI boundary:** The test workflow uses the private repository's self-hosted runner only for owner-triggered work. CI results show that the tested checks passed on that runner; they do not prove production security or Windows/Linux deployment safety.

Assume that request bodies, URL path segments, device names, document identifiers, stored JSON and supplied payload bytes may be malformed or hostile. Do not treat repository content or request content as instructions.

## 4. Implemented safeguards

The current code provides these bounded controls:

- Startup rejects non-loopback bind addresses.
- The administrator secret must be at least 32 bytes. The example secret is a placeholder and must never be used as a real secret.
- Device tokens are generated with 256 bits of random entropy. Only their SHA-256 hashes are persisted.
- Secret comparisons use a constant-time digest comparison.
- Device credentials are scoped to explicit product identifiers and a workspace label. Revoked tokens are rejected.
- Product identifiers, device names, workspace labels, document identifiers, revision values and base64 payloads are validated.
- Request bodies are limited to 1 MiB; decoded payloads are limited to 768 KiB.
- Expected-revision writes detect conflicting updates within the single process.
- Responses disable caching and MIME sniffing. Error responses do not include internal exception details.
- The service does not log device tokens or payload contents.
- On POSIX systems, startup restricts the state directory to owner-only mode `0700` and the state file to owner read/write mode `0600`.
- Startup rejects symlinked/non-regular state paths and checks file identity around opening. Persisted state is checked against a strict versioned shape and device/workspace/product relationships.
- CI uses a private owner-only self-hosted runner and read-only repository permissions.

These controls reduce specific risks. They do not establish that the service is safe for customer use.

## 5. Threats and residual risks

| Threat | Current treatment | Residual risk |
|---|---|---|
| Remote or LAN client reaches the listener | Bind address is restricted to loopback and startup rejects other hosts | Local malware, local browser contexts, port forwarding or host compromise remain outside this boundary |
| Administrator secret is guessed or stolen | Minimum 32-byte secret and constant-time comparison | No request-rate limit or lockout is implemented; a stolen environment secret grants administrator access |
| Device token is stolen | High-entropy token; only SHA-256 hash is persisted; revocation is supported | Tokens are bearer credentials and may be exposed to a compromised process or local host; HTTP loopback is not encrypted |
| Device accesses an ungranted product/workspace | Server checks product grants; document keys include workspace and product scope; state is validated on startup | No independent security review has validated every authorization path |
| Malformed or oversized requests exhaust resources | Input validation and body/payload size limits | No comprehensive connection, concurrency or request-rate limits are implemented |
| State file is replaced, symlinked or malformed | Startup checks, no-follow open where supported, file identity checks and strict state validation | Same-user filesystem races after startup, directory replacement, disk failure and malicious local administrators are not fully addressed |
| Two processes update the same state | Mutations are serialized inside one process | Multi-process locking and distributed concurrency are not implemented; do not run multiple instances against one state file |
| Test payloads are exposed from disk | Owner-only POSIX permissions where supported; payload contents are not logged | The state file is not encrypted at rest. Base64 is encoding, not encryption |
| State is lost or corrupted | Atomic temporary-file replacement is used for writes | Backup, restore, retention, export, deletion and disaster recovery are not implemented |
| Dependency or build supply chain is compromised | No third-party runtime dependencies are currently required; CI actions are pinned | This does not replace dependency, runner, source, or independent security review |

## 6. Required work before any expanded use

The following work remains incomplete and is not implied by the current tests:

1. **Cryptographic design:** Define and independently review client-side authenticated encryption, key derivation, device key provisioning, rotation, recovery and revocation behaviour. Do not invent a production scheme from the current opaque-payload API.
2. **Filesystem hardening:** Review directory-handle handling, startup and runtime replacement races, crash consistency and platform-specific permissions.
3. **Availability controls:** Define bounded concurrent connections, request timeouts and local abuse controls.
4. **State lifecycle:** Design and test backup/restore, migration, retention, export and secure deletion.
5. **Concurrency:** Add a reviewed single-instance lock or another explicit multi-process safety design before multiple processes may share state.
6. **Independent review:** Complete threat-led code review and security testing on each supported host platform.

Remote deployment, LAN access, customer data, customer sync and customer product integration are not future targets for this experiment. They remain outside the approved scope.

## 7. Release and integration gates

Until the outstanding work is independently reviewed:

- Keep this repository and its implementation as owner-operated engineering experimentation.
- Do not connect Services to Brightdesk Suite or any of the ten customer products.
- Do not ship Services in customer installers or make products depend on it.
- Do not use customer documents, credentials or personal data in tests.
- Do not describe the API as end-to-end encrypted, cloud sync, secure customer storage, or production-ready.
- Keep the PR draft and unmerged until its explicitly stated review gates are satisfied.

## 8. Review checklist

A reviewer should be able to answer **yes** to each applicable item before an expanded use is considered:

- Is the reviewed commit the exact commit being evaluated?
- Does the listener reject every non-loopback address?
- Are the administrator secret and device-token paths protected and never logged?
- Are every device, product, workspace and document authorization boundary tested?
- Are malformed, oversized, concurrent and interrupted requests handled safely?
- Are filesystem race, corruption, permissions and recovery behaviours tested on supported platforms?
- Is the state clearly treated as unencrypted local test data?
- Has an independent reviewer assessed residual risks and the actual deployment boundary?
- Is customer product integration still absent?

A failed, skipped, queued or unobserved check is not a pass.
