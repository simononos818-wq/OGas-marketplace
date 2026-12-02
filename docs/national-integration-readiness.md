# OGas National Integration Readiness

## Product boundary

OGas is a LPG marketplace and compliance layer for Nigeria's informal LPG retailers. It connects buyers, independent retailers and supply partners. OGas is not a regulator, licensing authority, cylinder testing authority or gas plant.

Marketplace orders and a retailer's independent physical-shop walk-in sale are separate transaction types. New orders created by the marketplace API are tagged `source: marketplace`; independent walk-in receipts use `source: walkin`.

## Target architecture

1. **Retailer identity** — one OGas seller account linked to the retailer's facility/shop identity and verified business records.
2. **Regulatory facility verification** — an authorised NMDPRA integration, when access and specifications are granted, verifies the facility/operator licence and its current status.
3. **Cylinder verification** — an authorised NCRP integration, when access and specifications are granted, verifies cylinder identity, registry status, refill eligibility and hydrostatic-test status.
4. **Compliance decision layer** — OGas stores a time-stamped verification result, provider, subject identifier, response reference, expiry/recheck date and policy version. Facility status and cylinder status must never be conflated.
5. **Marketplace and order controls** — eligible sellers are discoverable; orders retain seller, product, price, payment, delivery and weight evidence.
6. **Settlement and audit** — payment confirmation, cash collection, delivery and escrow release are actor-attributed and idempotent. Financial balances must reconcile to immutable order-level ledger entries.
7. **Country adapters** — Nigeria-specific regulatory providers, currencies, payment rails and policy rules sit behind country-level adapters so expansion does not hard-code Nigerian assumptions into the marketplace core.

## Compliance rules

- OGas must not claim that an API check is a licence or regulatory approval issued by OGas.
- A retailer licence/facility check is distinct from cylinder registry and hydrostatic-test checks.
- Do not invent NCRP or NMDPRA endpoints, response fields, authorisation scopes or pass/fail rules.
- Do not auto-approve a seller when a provider is unavailable. Preserve a clear pending/manual-review state.
- Store the minimum necessary provider response data and retain an auditable verification history.
- Recheck on expiry, provider revocation, material seller changes and relevant order events according to the regulator's documented policy.
- A `kgDelivered` value is currently entered by the seller; it is an auditable seller declaration, not independent scale telemetry, certified measurement or proof of cylinder compliance. Define the meaning/tolerance of the reading and add compatible scale integration before making stronger claims.

## External dependencies before live regulatory integration

- NCRP API access is not yet confirmed as provisioned for production; obtain the official API specification, sandbox, authentication method, rate limits, permitted data use and support/SLA.
- NMDPRA integration access and an approved partner workflow must be confirmed directly with the Authority.
- Obtain written permission and data-protection terms before exchanging facility or cylinder records.
- Build provider adapters only after the real schemas and status semantics are supplied. No live NCRP/NMDPRA API integration is claimed by this branch.

## Release blockers identified during this engineering pass

1. **Commission accounting:** current code still reflects the older 5% online / 0% cash calculation. The current board policy is 5% on OGas-originated marketplace orders, including cash/pay-on-collection orders; independent shop walk-ins are excluded. Implementing this safely requires an order-level commission receivable and seller reconciliation ledger, including split-payment treatment. Do not simply change a percentage constant or deduct the full fee from the online portion.
2. **Legacy Firebase order creation:** `functions/index.js` exports a `createOrder` HTTPS function that trusts buyerId, sellerId and totals from the request body and does not visibly verify a Firebase ID token. The mobile client call sites and deployed function usage must be mapped before migrating or disabling it; do not break existing ordering.
3. **Production deployment target:** GitHub's default branch is `clean-deploy`; `main` and the feature branch also exist and are not aligned. Confirm the actual Vercel production branch and Firebase project before any production release.
4. **CI:** the earlier Paystack hardening branch passed its security-regression workflow, but its older Android workflow failed because it requested the obsolete Android SDK package `tools`. The current feature branch has a newer Expo-based Android workflow, but it is not triggered for feature-branch PRs. Validate that mobile build separately before a national rollout.
5. **Integration testing:** add Firebase Emulator tests for authorisation, transactions and Firestore rules, plus Paystack sandbox tests for success, wrong reference, wrong currency, wrong amount and duplicate webhook delivery.
6. **Live configuration:** verify deployed Firestore/Storage rules, Paystack webhook URL, Firebase project and environment configuration without exposing secrets.
7. **Walk-in records:** `/api/walkin` and `/api/walkin-sale` currently write to different record models and have different idempotency behaviour. Map every caller and define a single reporting/reconciliation model while keeping independent shop sales separate from marketplace orders.
8. **Dependency risk:** `npm ci` reports 29 dependency advisories (11 moderate, 16 high and 2 critical). Run a full `npm audit`, identify direct versus transitive exposure, and upgrade/test dependencies deliberately; do not apply a blind `--force` fix.

## Scope of this branch

This branch hardens order-state transitions, cash-collection evidence, escrow ledger atomicity and Paystack payment verification. It does not merge, deploy, change production configuration, claim regulatory API access or perform real-money transactions.
