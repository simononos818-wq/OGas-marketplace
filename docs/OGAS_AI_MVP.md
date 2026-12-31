# OGas AI marketplace MVP
## Baseline and release gate
Started from main at 129dbf3a7187017ac699a835553d2e5238085e06. GitHub default clean-deploy is a different tree without the marketplace app. Confirm the actual Vercel production deployment SHA and reconcile newer feature branches before merging. No production deployment or payment configuration changes in this branch.

## Existing components
- app/page.tsx: location-gated marketplace homepage.
- app/assistant/AssistantClient.tsx and app/api/assistant/route.ts: single-turn assistant, seller recommendations, Gemini fallback.
- lib/public-sellers.ts: approved seller projection, currently capped at 100 before filtering; price can be derived from legacy sizes, not guaranteed fresh.
- app/api/create-order/route.ts: authenticated retail order creation; server recalculates price; existing payment and commission behavior must be audited before reuse.
- lib/escrow.ts: payment-method-based commission, inconsistent with intended acquisition attribution. Do not change silently.
- app/api/chat/route.ts is order-participant messaging, not the AI assistant.

## Delivery stages
1. Classify requests, add AI-first UI behind a feature flag, retain marketplace navigation. Start with read-only seller search; ask for location and quantity when missing. Never infer availability from a listing alone. Provide fallback without AI.
2. Add authenticated, server-owned procurement requests, supplier eligibility and quote invitations. Capture destination, kg, delivery date and specification. Suppliers explicitly accept and submit expiring quotes; compare delivered totals. Admin-assisted sourcing until suppliers are onboarded.
3. Connect confirmed retail orders to existing validated checkout; add bulk order acceptance, delivery evidence, commission agreement and ledger. No automatic money movement by the model. Require explicit confirmation, authorization, idempotency and server-side pricing. Keep retail and bulk settlement separate.
4. Test in preview/staging with synthetic data and payment sandbox. Verify auth, tenant isolation, duplicate submission, stale quotes, failed payment, disputes, attribution and walk-in exclusions. No production rollout until reviewed.

## Commission policy
Desired policy: OGas-acquired retail orders are commissionable regardless of payment method; independent walk-ins are not. Bulk commission follows a signed supplier agreement. Existing main code instead locks commission by payment method; resolve settlement and collection implications before activation. Preserve historical orders and never retroactively recompute.

## Safety and privacy
Only allowlisted server operations; no direct model access to database or payment secrets. Enforce permissions and validation on every operation. Minimize location and conversation retention. Do not expose private buyer or supplier data. Escalate leaks and unsafe handling to emergency guidance. Commercial supply requires eligible authorized suppliers and delivery arrangements.
