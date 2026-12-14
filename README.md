# Brightdesk Services

Experimental owner-operated local service utilities for Brightdesk engineering. This repository is not a customer product, hosted Brightdesk cloud, customer storage service or required dependency for the Suite or any product. It is limited to loopback-only experiments for device enrolment, revocation and synthetic opaque-payload revision tests.

**Status: early engineering experiment — not production-ready or approved for customer use.** The current implementation provides a local health endpoint, administrator-controlled device enrolment and revocation, product-scoped device tokens, workspace isolation and revision-checked storage for synthetic opaque test payloads. It must not store customer documents or connect to customer clients. Services must not be presented as customer synchronisation. **Brightdesk will not have user accounts or sign-in.**

## No-account design

Brightdesk Suite and all ten products will not require or offer user accounts, sign-in, email/password registration, cloud identities or account-based subscriptions. Services uses device-level pairing/credentials only in local owner-operated tests. Those device credentials identify a test device, not a person or customer account, and do not enable customer synchronisation. Local use must never require a Services connection, account, or internet access. The administrator enrolment secret is an owner-operated service configuration secret, not a user login.

## Brightdesk boundaries

- Brightdesk-Services provides optional service APIs. It does not own the ten products' business logic or local data models.
- The ten product repositories remain independently usable and must continue to work offline without this service.
- Brightdesk-Engine owns shared native/core capabilities; Brightdesk-Common-Libs owns reusable contracts and utilities.
- Brightdesk-AI owns models, prompts, provider adapters and AI orchestration. AI is not a runtime requirement here.
- Brightdesk-Release-Tools owns release manifests and artifact verification.

## Included products

The API recognises exactly these product identifiers: pages, sheets, decks, notes, database, forms, lists, planner, to-do and workspace.

## Requirements

- Node.js **26.14.0** (pinned in .nvmrc and package.json).
- No third-party runtime or development dependencies are currently required.

## Local start

1. Install/select Node.js 26.14.0.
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

To change the port or data directory, use BRIGHTDESK_SERVICES_PORT or BRIGHTDESK_SERVICES_DATA_DIR. The host is restricted to 127.0.0.1 or ::1; LAN, remote and public binding are rejected. No remote reverse-proxy deployment is supported. The service speaks HTTP and is intended only for local owner-operated testing.

## Tests

~~~bash
npm run check
npm test
~~~

The tests use Node's built-in test runner and temporary state directories. There are no external service or paid API dependencies. The private macOS runner workflow executes only when triggered by the repository owner; contributor-controlled pull-request code from other authors is not run on that machine. Implementation revision `4b5bb5678e3639d4ce1c0fc6ad84248fa230e18f` passed [run 43415255757](https://github.com/conz20/Brightdesk-Services/actions/runs/43415255757) on Node.js 26.14.0: **43 tests passed, 0 failed, 0 skipped**, including the owner-only runner policy regression. The current PR branch contains a later README-only evidence-link update.

## API overview

The service exposes local development endpoints for synthetic test payloads. See [API reference](docs/API.md) and [architecture](docs/ARCHITECTURE.md).

## Reference and originality

The public storytold/artcraft-services repository was reviewed as an architectural reference for service boundaries, API routing, background work and storage. Brightdesk Services is an independent implementation. No ArtCraft source code, assets or proprietary implementation is copied into this repository. No external source code, assets or proprietary implementation are copied.


## Customer network boundary — not a customer feature

Brightdesk customer software is free forever and has no subscriptions, paid tiers, billing, accounts, sign-in, passwords or profiles. Customer products must remain usable offline. Their only permitted internet activity is checking, downloading and installing official Suite and individual-product updates. This Services repository's device-enrolment and synchronisation API is an experimental, owner-operated development foundation only; it is not approved for customer use, must not be connected to the Suite or product clients, and must not be presented as cloud sync or a customer feature. Do not add customer-facing network dependencies. GitHub access is for owner/developer maintenance only.

## Brightdesk customer platform scope

Brightdesk customer products are desktop-only for Windows, macOS and Linux. This repository does not create Android, iPhone, iPad or other mobile editions. This does not certify Services for native customer-platform deployment: Services remains a loopback-only owner-operated engineering experiment, not a customer dependency.

## Contribution and completion standard

Work is developed on a feature branch and reviewed through a pull request. Do not merge unverified changes or bypass required checks. Keep tests, documentation and implementation aligned. Mark work complete only when the relevant current commit has passed its required verification.

## Brightdesk portfolio

The customer suite contains exactly ten products: Pages, Sheets, Decks, Notes, Database, Forms, Lists, Planner, To Do and Workspace. Brightdesk-AI and shared engineering repositories are not additional customer products.


## Development runtime

The optional owner-operated Brightdesk Services repository uses Node.js **26.14.0 LTS** for its internal validation. Services remains experimental and optional; customer desktop applications must not depend on it to install, launch or run.

## Project #4 activity notifications

This repository's GitHub Actions workflow can send a minimal activity notification to the Brightdesk Project #4 monitor in `Brightdesk-Assets`. It covers approved repository activity events, including issues, pull requests, reviews, checks, releases and completed workflows. The sender runs on GitHub-hosted runners with read-only `GITHUB_TOKEN` permissions and uses the separate `BRIGHTDESK_PROJECT4_DISPATCH_TOKEN` secret only to notify `Brightdesk-Assets`. Payloads contain the approved repository name and activity category, not issue or pull-request text, commit messages, file paths, check output, artifacts or customer content.

This is maintainer-only automation, not a customer-facing feature or runtime dependency. Delivery remains inactive until the owner configures the dispatch secret and verifies an end-to-end event.
