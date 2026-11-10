# Brightdesk Services architecture

**Status:** early implementation baseline; production architecture still requires review.

## Goals

- Provide a small owner-operated local API experiment for device enrolment, revocation and synthetic payload revision tests.
- Preserve the rule that customer product functionality and data remain local and are never sent to this service.
- Use versioned, documented contracts with product-specific permissions.
- Keep AI, product logic, native engine code and release tooling in their existing owners.
- Avoid paid hosted dependencies and third-party runtime packages in the initial service foundation.

## Permanent free and no-account requirement

Brightdesk is free forever. Do not add subscriptions, paid tiers, premium features or account-based restrictions. There are no user accounts, customer passwords or customer profiles in Brightdesk Suite or any of the ten product areas. Do not add sign-up, sign-in, email registration, cloud identity or account recovery. Customers must never have to log in, create an account, enter a password or pay to use Brightdesk. Owner-operated local tests may use device pairing and device-scoped credentials; these represent test devices only and must not become person/customer accounts or enable customer synchronisation. The administrator enrolment secret is for the self-hosted service operator only, not an end-user login. Every product must remain fully usable locally without Services, accounts, or an internet connection.

## Current building blocks

~~~text
Owner-operated local test client
        |
        | loopback HTTP only (127.0.0.1 / ::1)
        v
Brightdesk Services HTTP API
  |-- administrator enrolment and device revocation
  |-- device token authentication and product scopes
  |-- workspace-scoped sync read/write with revision checks
  |
  v
Single-process JSON state store
  |-- device metadata and token hashes
  |-- opaque sync payloads and revision metadata
~~~

The API uses Node.js built-in HTTP and crypto modules. The current state store writes a temporary file and atomically renames it to reduce the chance of a partially written state file. Mutations are serialised within one process. This is not a multi-process lock or a horizontally scalable database.

## Workspace and product isolation

Each enrolled device has a workspace identifier and an explicit set of product identifiers. Sync keys are partitioned by workspace, product and document identifier. A device may only read and write products included in its device token scope. Devices enrolled into the same workspace and product scope can exercise the same synthetic test-payload identifiers. This behavior is not approved for customer documents or production product clients.

Workspace assignment is an administrator-controlled label for separating device data. It is not a user account, person identity, organisation identity, or sign-in system. Do not evolve it into an account model. The default workspace is "default"; administrators should assign distinct workspace IDs where isolation is required.

## Data and encryption boundary

The server stores payloads as opaque base64 strings and never attempts to decrypt them. It does not currently implement client-side encryption, key exchange, device-key recovery or end-to-end key management. Those responsibilities must be designed and implemented in the product clients before the service can claim end-to-end encryption. Remote deployment is not supported; the startup entry point rejects non-loopback bind addresses.

## Decisions and future stages

1. **Keep services disconnected from products.** Customer products remain fully functional offline and must not configure or call this experimental service.
2. **Start with a small dependency-free API.** Use the Node.js runtime already targeted by the Brightdesk desktop ecosystem; keep runtime dependencies at zero for the first foundation.
3. **Use versioned HTTP contracts.** Current endpoints live under /v1; incompatible changes require a new version or an explicit migration plan.
4. **Keep the initial store replaceable.** Add a storage interface and migrate to SQLite/PostgreSQL only after the data model, migrations, backup/restore and operational requirements are agreed and tested.
5. **Add capabilities in gated stages.** Device enrolment and workspace administration; audited client encryption/key recovery; persistent database migrations; backup and restore; durable background jobs; storage adapters; monitoring and product integration. Do not add user accounts, customer identity or sign-in.

## Non-goals of this first increment

- A hosted Brightdesk cloud, customer document store or customer sync service.
- Billing, subscriptions or metered provider access.
- AI models, prompts, model routing or agent orchestration.
- Owning product documents or implementing their business rules.
- LAN or public network exposure, remote reverse proxies or customer-client integration.
- Production readiness, multi-instance operation or high availability.


## Superseding customer connectivity decision

The Suite and all ten products are free forever and must not contain subscriptions, billing, user accounts, sign-in, passwords or customer profiles. Customer product use must be fully local and offline. The only permitted internet activity in customer-facing software is checking, downloading and installing official Suite and individual-product updates. No customer cloud sync, remote storage, remote AI, telemetry, analytics, crash reporting, advertising or online collaboration is approved. The current device-enrolment and sync API in this repository is an experimental owner-operated foundation only; it is not a customer product feature and must not be integrated into customer clients or release packages. Keep it disconnected from customer runtime architecture unless the owner explicitly changes this rule.
