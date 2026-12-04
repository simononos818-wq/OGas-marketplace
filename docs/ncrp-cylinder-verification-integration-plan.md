# NCRP Cylinder Verification Integration Plan

**Status:** preparation only. OGas must use NCRP's current official partner process, documentation, sandbox and written authorisation. This document does not claim that OGas has API access, an NCRP endorsement or a live connection.

## 1. Objective

Prepare OGas to request and, if approved, integrate NCRP cylinder-registry and refill-eligibility information into its LPG marketplace. The purpose is to make cylinder checks traceable and to help authorised market participants use the official registry process.

NCRP remains the owner/operator of its registry and the authority for the meaning and permitted use of its records. OGas must not describe itself as the regulator or invent a cylinder approval.

## 2. Keep the verification subjects separate

OGas must maintain distinct records and decisions for:

1. **Seller identity:** the person/business account registered on OGas.
2. **Retail facility/operator authorisation:** the relevant facility and licence status confirmed through NMDPRA or its expressly authorised channel.
3. **Cylinder identity and registry status:** the individual cylinder checked through NCRP's approved process.
4. **Refill eligibility:** the exact outcome and rules NCRP documents for the particular cylinder and transaction context.

A positive result in one category never substitutes for another. A verified retailer does not make every cylinder compliant; a registered cylinder does not prove that a retailer or filling facility is licensed.

## 3. Proposed OGas cylinder-check workflow

1. Capture the minimum cylinder identifier required by NCRP's official specification. Do not assume the identifier format before receiving the specification.
2. Obtain any required seller/customer notice, consent or other lawful basis before transmitting data.
3. Submit the check from a server-side OGas adapter using NCRP-approved credentials and the approved environment.
4. Validate the response against the exact official schema and version.
5. Store a verification event with provider, environment, check time, correlation/reference ID, permitted result fields, schema/policy version and next-check rule.
6. Map only documented NCRP outcomes to OGas states.
7. Apply the approved outcome at the appropriate stage: seller onboarding, listing, order acceptance, refill/fulfilment or handover. Do not assume that one check can be reused indefinitely.
8. If a response is unknown, malformed, contradictory, expired, unavailable or cannot be authenticated, do not label the cylinder verified. Use the NCRP-approved retry/manual escalation process.
9. Recheck when required by NCRP, including any documented expiry, registry change, revocation, incident or transaction-specific rule.

## 4. Internal data model (conceptual only)

These are proposed OGas-owned fields, not NCRP API fields. Final mapping must follow the official specification.

### Cylinder record
- OGas cylinder record ID
- Seller/facility association where relevant
- Cylinder identifier as permitted by NCRP
- Minimal permitted cylinder attributes
- Current OGas verification state
- Last checked timestamp and next-check rule
- Marketplace/fulfilment eligibility state, separately from registry state

### Append-only verification event
- Event ID and OGas cylinder record ID
- Provider: NCRP
- Environment: sandbox or production
- Provider correlation/reference ID
- Request and response timestamps
- Documented status code and safe normalised outcome
- Permitted registry/test information and validity dates, if supplied
- API/schema and OGas policy versions
- Initiating actor/service identity
- Error category and manual-review outcome, if applicable

Do not store API tokens, secrets or unnecessary personal information in these records or logs. Store only data NCRP permits OGas to retain.

## 5. Server-only integration boundary

Implement a provider adapter only after NCRP supplies the current official technical specification and authorises OGas.

The adapter must provide:
- Approved authentication and secret storage on the server only.
- Strict request and response schema validation.
- Timeouts, bounded retries and backoff.
- Idempotency/correlation handling where supported.
- Rate-limit and provider-outage handling.
- Safe structured logs with secrets and personal data redacted.
- Explicit sandbox/production separation.
- Auditable checks and controlled reverification.
- Monitoring for errors, latency, unusual lookup volume and credential failure.

Do not invent endpoint URLs, HTTP methods, fields, authentication scopes, status meanings, rate limits or refill rules. Do not scrape a portal or use undocumented endpoints as a substitute for partner access.

## 6. Marketplace enforcement and customer claims

- Enforce required checks server-side at the relevant seller/order/fulfilment boundaries.
- Never allow a seller or buyer client to set its own cylinder verification state.
- Unknown or unavailable responses must not become a positive result.
- Apply only the outage and exception policy NCRP has approved. Until then, hold the relevant new check for manual resolution rather than claiming it passed.
- Show customers only claims NCRP permits, with the scope and date of the actual check.
- Do not imply that registry lookup alone guarantees cylinder condition, safe handling, correct filling weight or lawful facility operation.
- Keep the cylinder result distinct from facility licensing, weight records, delivery confirmation and OGas escrow state.

## 7. Information to request from NCRP

Request through the existing NCRP programme contact and the authorised technical team:

1. Confirmation of OGas's current participant status and the exact next step for technical/API onboarding.
2. Written confirmation of whether OGas is eligible to act as a technology/marketplace integration partner and the permitted use cases.
3. Current API documentation, versioned OpenAPI/Postman collection and change policy.
4. Sandbox URL, credentials, test identifiers and sample responses.
5. Supported cylinder identifiers and required request fields.
6. Exact response fields, status codes and definitions, including registered, unknown, expired, invalid, suspended, blocked or refill-eligible states only where those states actually exist in the official schema.
7. Whether results are synchronous, asynchronous, webhook-driven or polling-based.
8. Authentication, scopes, credential rotation, IP allowlisting/signing/mTLS requirements and rate limits.
9. Recheck requirements, caching rules, validity periods and registry-change notifications.
10. Permitted response storage, buyer-facing display, data-sharing terms, retention and deletion requirements.
11. SLA/support contact, incident escalation, UAT/certification and production approval process.
12. Whether NCRP can facilitate introductions to participating licensed filling points, retailers, distributors or other programme partners, and under what conditions.

## 8. Security, privacy and governance

Before live data exchange:
- Obtain written partner approval and data-sharing terms.
- Document the lawful basis, seller/customer notices and consent where required.
- Minimise transmitted and retained data.
- Restrict access by role and log administrative access.
- Keep credentials in server-side secret management; never commit them to Git, expose them in browser/mobile code, paste them into chat or log them.
- Define retention, deletion, incident response and credential-revocation procedures.
- Separate sandbox and production data.

## 9. Acceptance tests before launch

- A valid documented test identifier returns the expected documented outcome.
- Unknown, malformed, missing, contradictory or unauthenticated responses are never marked verified.
- Expired or restricted states follow NCRP's documented policy.
- Timeout, 5xx, rate limit and provider outage do not create a positive verification.
- Duplicate requests and webhook replays do not create inconsistent state or duplicate events.
- Seller/buyer clients cannot edit verification status.
- A facility licence result cannot satisfy a cylinder check, and a cylinder result cannot satisfy facility licensing.
- Customer-facing wording matches the permitted result and actual check time.
- Audit history identifies what was checked, when, by which provider and under which policy/schema version.

## 10. Release gates

No production integration is complete until:
- NCRP confirms OGas's partner pathway and grants written access.
- OGas receives and reviews the current official specification and data-sharing terms.
- The adapter and mapping are implemented against the real schema.
- Contract, security, failure-mode and privacy tests pass in sandbox.
- NCRP completes any required UAT/certification and approves production access.
- Production credentials, monitoring, incident response and reverification are configured.
- OGas operations staff have a documented exception/escalation process.

**Current statement:** OGas is preparing for an authorised NCRP cylinder-verification integration. It does not yet claim a live NCRP API connection, NCRP endorsement or authority-issued verification.
