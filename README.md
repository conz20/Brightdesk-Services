# Brightdesk Services

Brightdesk Services is optional, owner-operated engineering infrastructure for controlled local development and maintenance workflows. It is not a customer product, a hosted Brightdesk service or part of the ten-product customer suite.

## Current status

The `main` branch contains this repository scope document. A separate draft implementation is under review in [PR #1](https://github.com/conz20/Brightdesk-Services/pull/1).

The draft provides a loopback-only local HTTP service for engineering experiments, including:

- A local health endpoint.
- Administrator-controlled test-device enrolment and revocation.
- Device-scoped permissions for the ten approved product identifiers.
- Workspace separation and revision-conflict handling for synthetic opaque payloads.
- Hashed device tokens rather than persisted plaintext tokens.
- Request and payload size limits.
- Owner-restricted local state files on POSIX systems, with symbolic-link rejection.

The exact-head macOS ARM64 CI run for the current draft passed all 29 regression tests. This is source-level test evidence; it does not establish production readiness or native Windows/Linux operation.

## Mandatory boundaries

- Services is never a customer product or customer runtime dependency.
- Do not connect it to Brightdesk Suite or any of the ten customer products.
- Do not describe it as customer cloud sync, online collaboration or a customer document store.
- It must bind only to `127.0.0.1` or `::1`. Remote, LAN and public bind addresses are rejected.
- Use synthetic test values only. Never store customer documents or real customer data in the opaque-payload test endpoints.
- It introduces no customer accounts, sign-ins, passwords, profiles, customer identities, telemetry, advertising, analytics or remote AI.
- Brightdesk's official update and language-resource delivery rules are separate; this repository is not a general-purpose network service.

## Security limitations

The draft is an engineering experiment, not production infrastructure:

- Client-side authenticated encryption, key derivation, key exchange, rotation and recovery are not implemented.
- The local JSON state store is not encrypted at rest.
- No remote/LAN deployment, TLS or reverse-proxy deployment path is supported.
- Distributed rate limiting, abuse protection, multi-process concurrency, backup/restore, retention and deletion workflows are not implemented.
- Formal threat modelling, independent security review and penetration testing remain outstanding.

Keep the implementation PR draft and unmerged. Do not approve it for customer use or product integration while these limitations remain.

## Supported development platforms

Brightdesk customer software is desktop-only: Windows, macOS and Linux. This repository does not create Android, iPhone, iPad or other mobile editions.

## Customer product scope

The approved Brightdesk customer suite contains exactly ten products: Pages, Sheets, Decks, Notes, Database, Forms, Lists, Planner, To Do and Workspace. Brightdesk-AI and shared engineering repositories are not additional customer products.

## Development

The draft implementation uses Node.js 24.22.2. Its checks are documented in the implementation branch:

~~~sh
npm ci --no-audit --no-fund
npm run check:node
npm run check
npm test
~~~

These commands and the 29-test result apply to the implementation branch, not to the current `main` branch until the implementation is reviewed and merged. Keep work on feature branches, add regression tests for behaviour changes, and do not bypass the existing review and safety gates.
