# Brightdesk Services

Optional, self-hosted services for Brightdesk. The service layer is designed to add secure device management, workspace-scoped synchronisation, user-controlled storage and background processing without making a hosted cloud, subscription or permanent internet connection mandatory.

**Status: early foundation — not production-ready.** The current implementation provides a health endpoint, administrator-controlled device enrolment and revocation, product-scoped device tokens, workspace isolation, and revision-checked storage for opaque sync payloads. Product integration, client-side encryption and key recovery, a production database, backups, deployment hardening and operational monitoring remain future work. **Brightdesk will not have user accounts or sign-in.**

## No-account design

Brightdesk Suite and all ten products will not require or offer user accounts, sign-in, email/password registration, cloud identities or account-based subscriptions. Services uses device-level pairing/credentials only when optional device synchronisation is enabled. Those device credentials identify a device, not a person or customer account. Local use must never require a Services connection, account, or internet access. The administrator enrolment secret is an owner-operated service configuration secret, not a user login.

## Brightdesk boundaries

- Brightdesk-Services provides optional service APIs. It does not own the ten products' business logic or local data models.
- The ten product repositories remain independently usable and must continue to work offline without this service.
- Brightdesk-Engine owns shared native/core capabilities; Brightdesk-Common-Libs owns reusable contracts and utilities.
- Brightdesk-AI owns models, prompts, provider adapters and AI orchestration. AI is not a runtime requirement here.
- Brightdesk-Release-Tools owns release manifests and artifact verification.

## Included products

The API recognises exactly these product identifiers: pages, sheets, decks, notes, database, forms, lists, planner, to-do and workspace.

## Requirements

- Node.js **24.22.2** (pinned in .nvmrc and package.json).
- No third-party runtime or development dependencies are currently required.

## Local start

1. Install/select Node.js 24.22.2.
2. Create a unique administrator enrolment secret containing at least 32 bytes. For example:

   ~~~bash
   node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
   ~~~

3. Set the secret and start the service:

   ~~~bash
   export BRIGHTDESK_SERVICES_ENROLLMENT_SECRET='replace-with-your-generated-secret'
   npm start
   ~~~

The service binds to 127.0.0.1:12345 by default and stores its state in ./data/state.json. The data directory is created with restrictive permissions where supported. Do not commit secrets or the data directory.

To change the bind address, port or data directory, use BRIGHTDESK_SERVICES_HOST, BRIGHTDESK_SERVICES_PORT or BRIGHTDESK_SERVICES_DATA_DIR. Binding to a non-loopback interface requires the explicit setting BRIGHTDESK_SERVICES_REMOTE_DEPLOYMENT=acknowledged; place a trusted TLS reverse proxy in front of the service and protect the host and data directory. The service itself currently speaks HTTP, not HTTPS.

## Tests

~~~bash
npm run check
npm test
~~~

The tests use Node's built-in test runner and temporary state directories. There are no external service or paid API dependencies.

## API and security notes

See docs/API.md, docs/ARCHITECTURE.md and docs/SECURITY.md.

The sync API accepts base64-encoded opaque payloads. It does **not** encrypt data or manage client keys. A client must encrypt and authenticate data before sending it; until client-side encryption, key lifecycle and recovery are implemented and reviewed, this must not be described as verified end-to-end encrypted sync. The current JSON state store is a single-process foundation, not a production multi-instance database.

## Reference and originality

The public storytold/artcraft-services repository was reviewed as an architectural reference for service boundaries, API routing, background work and storage. Brightdesk Services is an independent implementation. No ArtCraft source code, assets or proprietary implementation is copied into this repository. Its published licence is restrictive; no code reuse is assumed.


## Customer network boundary — not a customer feature

Brightdesk customer software is free forever and has no subscriptions, paid tiers, billing, accounts, sign-in, passwords or profiles. Customer products must remain usable offline. Their only permitted internet activity is checking, downloading and installing official Suite and individual-product updates. This Services repository's device-enrolment and synchronisation API is an experimental, owner-operated development foundation only; it is not approved for customer use, must not be connected to the Suite or product clients, and must not be presented as cloud sync or a customer feature. Do not add customer-facing network dependencies. GitHub access is for owner/developer maintenance only.
