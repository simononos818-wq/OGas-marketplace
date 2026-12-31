# OGas AI fraud and abuse controls

## Implemented in this MVP slice
- Authenticated bulk sourcing request submission using Firebase ID tokens.
- Server-side validation of quantities, destination, specification and request reference.
- Firestore transactional per-account limit: three bulk requests per hour.
- Idempotency records prevent duplicate request creation on retries.
- Rate-limit security events record the account, route and a one-way hash of the observed client IP; raw IP is not persisted here.
- Supplier quotations, prices and availability are not fabricated. Submitted requests remain sourcing requests until supplier confirmation.

## Required before commercial launch
1. Extend abuse throttling to a shared edge or durable store for AI chat and retail order routes; current in-memory assistant rate limit is per server instance and is not a reliable global limit.
2. Add device/IP reputation and bot challenges where supported, with human review for ambiguous risk rather than automatic account bans.
3. Add transaction risk checks for duplicate payment references, order velocity, price changes, buyer/seller collusion indicators, repeated failed door-code attempts and suspicious payout changes.
4. Keep payment webhooks idempotent, verify provider signatures, and reconcile provider settlement records before changing payment status.
5. Maintain append-only security audit events with restricted access and retention limits.
6. Add admin review queues, case notes, appeal paths and alerting. Do not expose risk scores to other users.
7. Run abuse simulations and regression tests before enabling any automated hold or block in production.

## Policy
Risk signals are indicators, not proof of fraud. Avoid discriminatory profiling. Apply proportionate friction, protect legitimate high-volume commercial buyers, and require human review before freezing funds or permanently restricting accounts.
