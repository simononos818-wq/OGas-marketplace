# NMDPRA Retailer Verification API Integration Plan

**Status:** preparation only — no NMDPRA API specification, sandbox credentials or production authorisation has been supplied to OGas.

## 1. Objective

Prepare OGas to onboard LPG retailers and verify the relevant facility/operator licence status through an authorised NMDPRA integration. OGas is a marketplace and compliance-recording layer; NMDPRA remains the regulator and source of authoritative licensing decisions.

The integration must not claim that OGas issues, renews or approves licences. A seller is not "NMDPRA verified" merely because documents were uploaded or an API request was attempted.

## 2. Keep three verification subjects separate

1. **Person / business identity:** the seller account holder and business identity evidence collected by OGas.
2. **Retail facility / operator authorisation:** the facility, outlet, operator or licence record that NMDPRA confirms. The precise subject and identifiers must follow NMDPRA's official specification.
3. **Cylinder status:** cylinder registry, refill eligibility and hydrostatic-test information, if available through NCRP or another authorised provider. This is not the same as a retailer's facility licence.

A seller account may operate more than one facility. Model facility verification against a facility record, not as one permanent boolean on the seller account.

## 3. Proposed onboarding flow

1. Seller creates an OGas account and submits required business/facility details and supporting evidence.
2. OGas validates required fields and creates a facility record with status `pending_verification`.
3. An authorised backend adapter submits only the minimum required identifiers to the NMDPRA service, after the required consent/legal basis and access approval are in place.
4. OGas validates the response against the official schema and records provider, request/correlation ID, check time, result, expiry/recheck date and policy version.
5. The compliance decision layer maps only documented NMDPRA statuses to OGas states. Unknown, ambiguous, malformed or unavailable responses remain pending/manual review; they must never become approved by default.
6. An authorised operations reviewer resolves exceptions using documented procedures and records the reviewer, reason and evidence reference.
7. Marketplace eligibility is computed server-side from current facility status and OGas policy. The client must not be able to set its own verification state.
8. Reverification runs on expiry, provider notification/revocation, material facility changes and the schedule NMDPRA authorises.

## 4. Proposed internal data model

These are OGas-owned conceptual fields, not claimed NMDPRA response fields. Final names and mappings must be agreed after the official API schema is received.

### Facility record
- OGas facility ID
- Seller account ID
- Facility name and address
- State / LGA / coordinates where required
- Facility category/type as defined by the Authority
- Authority-issued facility/operator identifier, if provided
- Submitted business identity and document references
- Current OGas verification state
- Marketplace eligibility state

### Verification history (append-only)
- Verification ID and facility ID
- Provider name and environment (sandbox/production)
- Provider request/correlation/reference ID
- Check timestamp and response timestamp
- Normalised status plus original permitted status code
- Licence/authorisation type and validity dates, only where supplied and permitted
- Response schema/version and OGas policy version
- Next check date
- Error category / manual-review reason
- Actor or service identity that initiated the check

Do not store access tokens, API secrets or unnecessary raw personal data in seller-facing records or logs. Store only permitted response fields and protect sensitive evidence with strict access controls and retention limits.

## 5. Provider adapter boundary

Implement a server-only provider adapter after NMDPRA supplies the real specification. Keep provider-specific transport and schemas out of buyer/seller UI and core order logic.

The adapter must support:
- Authenticated server-to-server requests using the Authority's approved method.
- Strict request/response schema validation.
- Timeouts, bounded retries with backoff, idempotency/correlation IDs where supported.
- Rate-limit handling and circuit breaking.
- Safe structured logs with secrets and personal data redacted.
- Explicit distinction between `verified`, `not_verified`, `expired`, `suspended/revoked` (only if the Authority defines these), `pending`, `manual_review` and `provider_unavailable`.
- Audit history and controlled reverification.
- Sandbox/production environment separation and server-side secret storage.

Do not invent endpoint URLs, HTTP methods, field names, licence categories, status meanings, auth scopes or pass/fail rules. Do not call an undocumented public endpoint or scrape a regulator portal as a substitute for authorised API access.

## 6. Marketplace enforcement

- Eligibility is evaluated on the server for seller discovery, order creation and order fulfilment.
- A seller whose required facility authorisation is missing, expired, suspended/revoked or unresolved must not be silently treated as eligible.
- Provider outage must not auto-approve a new seller. Apply the Authority-agreed outage policy; absent such policy, hold new onboarding for manual review and avoid misrepresenting the status.
- Preserve already-created order evidence and apply any regulator-directed suspension policy to future orders.
- Show buyers a precise, dated explanation of what was checked. Never imply that a facility licence check proves a cylinder is compliant or that a particular refill is safe.

## 7. Security, privacy and governance

Before live data exchange, obtain written confirmation of:
- OGas's approved partner role and permitted use cases.
- Data-controller / processor responsibilities, lawful basis, seller notice/consent wording, retention, deletion and data-subject request process.
- Permitted identifiers and response fields, access scopes and whether data can be displayed to buyers.
- Credential issuance, rotation, revocation, IP allowlisting, signing/mTLS requirements and incident contacts.
- Sandbox and production environments, test accounts, rate limits, uptime/support expectations and change-notification process.
- Whether checks are synchronous, asynchronous, webhook-based or polling-based.
- Audit, reporting and regulator oversight requirements.

Credentials must be held in server-side secret management and must never be committed to Git, placed in browser/mobile bundles, pasted into chat or written to logs.

## 8. Acceptance tests before launch

- Correct valid facility record maps to the Authority's documented positive status.
- Unknown, malformed, missing or contradictory response is not approved.
- Expired, suspended or revoked authorisation follows the documented block/review policy.
- Timeout, 5xx, rate limit and provider outage do not approve a seller.
- Duplicate requests and webhook replays do not create duplicate history or inconsistent state.
- Seller cannot alter facility verification state from the client.
- One seller with multiple facilities gets independent facility outcomes.
- A facility check cannot satisfy cylinder verification, and a cylinder check cannot satisfy facility licensing.
- Buyer-facing claims match the actual check, timestamp and permitted disclosure.
- Audit records identify who/what checked, when, against which provider response and policy version.

## 9. Information OGas needs from NMDPRA

Request the official:
1. API integration specification and versioned OpenAPI/Postman collection.
2. Sandbox base URL, test credentials and test facility records.
3. Authentication method, scopes, credential rotation and network requirements.
4. Required search/verification identifiers and exact request/response schemas.
5. Official licence/facility categories and every status code's meaning.
6. Licence validity, expiry, suspension/revocation and change-notification behaviour.
7. Synchronous/asynchronous workflow, webhooks, polling and idempotency rules.
8. Rate limits, timeout expectations, uptime/SLA and technical support/escalation contact.
9. Data-sharing agreement, permitted use, buyer-display rules and retention requirements.
10. Certification/UAT steps and written approval required before production credentials are issued.

## 10. Release gates

No live integration is complete until:
- NMDPRA confirms the partner workflow and grants authorised access.
- OGas receives and reviews the official specification and data-sharing terms.
- The adapter and status mapping are implemented against the real schema.
- Sandbox contract tests and security tests pass.
- NMDPRA completes any required UAT/certification and authorises production.
- Production credentials, monitoring, incident response and reverification jobs are configured.
- Operations staff have a documented exception and manual-review process.

**Current statement:** OGas is preparing its architecture and onboarding workflow for NMDPRA integration. It does not yet claim a live NMDPRA API connection, NMDPRA endorsement, or authority-issued seller verification.
