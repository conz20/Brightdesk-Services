# Optional service boundary: external source review

**Reviewed source:** `storytold/artcraft`, tag `artcraft-v0.41.1`, commit `07ebde1454d4bc99f0d9add90618fb4d871f6b1d`.

## Brightdesk Services remains optional

Brightdesk-Services is an owner-operated local experiment. It is not a hosted Brightdesk cloud, customer account system, synchronisation service or required runtime dependency. The ten customer products must remain independently installable and usable offline.

## Why the ArtCraft service layer is not imported

The source contains session/cookie management, a hosted API origin, service-specific response models, provider routes, job submission and polling, remote media references and cost estimation. Those are integral parts of ArtCraft's account-backed creative-service model. They are not portable local-service utilities.

In particular, the reviewed native backend includes session and wire layers under `artcraft-native/src/backend/`; the provider job modules include service URLs and request identifiers. Reusing these layers would introduce a remote backend dependency and user/session semantics Brightdesk does not permit.

## Allowed local owner-operated boundaries

Any Brightdesk Services experiment must remain:
- bound to loopback unless a separate owner-approved security decision changes that boundary;
- optional, with no product startup dependency;
- independent of customer accounts and subscription status;
- limited to synthetic or owner-controlled test payloads, not customer documents or content;
- documented with explicit storage, authentication, permissions and recovery behaviour;
- unable to require Internet access for normal product operation.

## Do not import

Do not import ArtCraft cookies, visitor IDs, login tokens, API origins, account state, provider endpoints, remote job records, CDN media links, billing or cost-estimate logic. Do not make Brightdesk Services a mirror of the ArtCraft backend or a mandatory substitute for local processing.

## Status

No ArtCraft service server, API client or session implementation was copied. This document is a source boundary record only and does not approve Brightdesk-Services for production use.