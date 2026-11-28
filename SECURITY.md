# Brightdesk Security Policy

**Repository:** Brightdesk-Services  
**Status:** Experimental owner-operated infrastructure  
**Owner model:** Owner-only; no customer product may depend on this service without a separate approved architecture and security review.

## Supported versions

This service is experimental and is not a production customer-runtime dependency. Security fixes are assessed against the default `main` branch and exact affected commit. Do not describe the service as production-ready or continuously available.

## Reporting a vulnerability

Do not publish vulnerability details, exploit steps, credentials, private data or unreleased security information in public issues, pull requests, discussions or commits.

- **Public repositories:** Use GitHub's **Security → Report a vulnerability** option only when it is visible and enabled. A `SECURITY.md` file alone does not enable private vulnerability reporting.
- **If private reporting is unavailable:** Request a private reporting route without technical details, exploit code, secrets or sensitive material.
- **Private repositories:** Use an owner-approved private channel. Do not copy private source, service data, logs or credentials to an unapproved external service.

No bug bounty or fixed response-time commitment is offered. Never attach personal information, tokens, signing keys or recovery codes.

## Scope and service safety

This policy covers service APIs, configuration, authentication and authorization, storage, encryption, network boundaries, deployment, secrets, logs and infrastructure dependencies.

- Keep the service owner-operated and experimental until a separate production approval.
- Do not make customer-facing Brightdesk products depend on this service.
- Do not introduce accounts, telemetry, advertising, analytics, cloud sync or remote AI into customer products.
- Keep credentials out of source control and scope every service token to the minimum required operation.
- Validate request size, origin, path, schema and authentication before processing.
- Do not store or transmit customer documents, projects or personal content.

## Response and handling

- Treat reports as confidential and share details only with the project owner.
- Preserve only the minimum non-sensitive evidence needed to reproduce the issue.
- Revoke or rotate exposed credentials; removing them from a later commit is not sufficient.
- Record the affected endpoint, data boundary, fix commit and verification.
- Coordinate public disclosure only after the issue and fix have been assessed.

## Repository access

Brightdesk-Services remains owner-only unless a separate explicit approval changes that rule. CODEOWNERS requests review but does not enforce it unless a matching branch rule requires code-owner approval.

## Operational status

A running prototype, deployment workflow or successful CI job does not establish production readiness. Do not claim encryption, resilience, backup, availability, monitoring or incident response controls are active until each has been implemented and tested.
