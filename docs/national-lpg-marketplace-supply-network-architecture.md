# OGas National LPG Marketplace and Supply-Network Architecture

**Product direction:** OGas is a digital marketplace and compliance-recording layer connecting Nigeria's LPG supply chain, from wholesale supply and gas plants through distributors and retailers to households and businesses.

**Operating principle:** OGas is the digital network. The founder's physical shop is one independent market participant and must remain operationally and financially separate from the marketplace.

## 1. Vision and scope

OGas should make it easier for market participants to discover one another, establish trusted commercial relationships, place and fulfil orders, record transactions and build a reliable operating history.

The long-term network may include:
- Depots and wholesale suppliers.
- LPG gas plants and filling facilities.
- Distributors and bulk buyers.
- Retailers and approved cylinder-exchange/service operators.
- Households and commercial end users.
- Delivery/logistics partners.
- Banks, payment providers and eligible financing partners.
- Regulatory and registry systems through expressly authorised integrations.

The platform must not imply that every participant is directly connected, approved or available nationwide until that is true and evidenced.

## 2. Build the network in stages

### Stage A — Prove the core retail marketplace
- Buyer discovery of available sellers and current prices.
- Seller onboarding, facility records and clear operating status.
- Order creation, payment choice, escrow where applicable, fulfilment and delivery confirmation.
- Delivery-weight declaration and timestamped receipt.
- Dispute, cancellation, refund and reconciliation workflows.
- Seller and buyer support, fraud controls and reliable order history.

### Stage B — Establish compliance and trust integrations
- NMDPRA facility/operator authorisation checks through an approved process.
- NCRP cylinder registry checks through an approved process.
- Distinct records for seller identity, facility authorisation and individual cylinder checks.
- Clear manual-review and provider-outage states.
- Audit trail and policy-controlled marketplace eligibility.

### Stage C — Bring suppliers and distributors onto the network
- Business profiles and partner due diligence.
- Supplier discovery and service-area coverage.
- Retailer-to-supplier enquiries and quote requests.
- Wholesale ordering with agreed minimum quantities, delivery terms and payment conditions.
- Order status, fulfilment evidence and invoice/receipt records.
- Partner performance and dispute history.

Start with introductions, enquiries and quote requests before promising real-time wholesale stock, prices, credit or automated procurement. Those capabilities require reliable partner data and commercial agreements.

### Stage D — Expand fulfilment and financial services
- Delivery partner onboarding and dispatch workflows.
- Reconciliation for online, split and cash/pay-on-collection orders.
- Seller transaction histories suitable for responsible financing assessment.
- Financing only through regulated/qualified partners with clear consent and underwriting.
- Additional energy categories such as CNG only after a separate regulatory, supply and product assessment.

## 3. Core product areas

### Buyer marketplace
- Location-aware seller discovery with clear coverage and availability.
- Price comparison on a consistent unit basis (for example, price per kg).
- Transparent fees, fulfilment options and delivery estimates only when supported.
- Order tracking, receipts, support and dispute resolution.

### Retailer workspace
- Business and facility profile.
- Required compliance status and outstanding actions.
- Price, availability and stock declarations.
- Order acceptance and fulfilment workflow.
- Weigh-and-fill/delivery-weight records where legally and operationally appropriate.
- Payout, cash collection, fees and transaction reconciliation.
- Sales history and support.

### Supplier/distributor workspace
- Verified business and facility profile.
- Products/services, locations and service coverage.
- Enquiry and quote management.
- Wholesale order and delivery status.
- Invoices, receipts and account reconciliation.
- Retailer relationship management with appropriate permissions.

### Operations and compliance console
- Seller, facility and partner review queues.
- Separate NMDPRA and NCRP provider checks and histories.
- Exceptions, expiry and reverification.
- Order disputes, payment reconciliation and audit events.
- Role-based access and reasoned administrative decisions.

## 4. Shared data model principles

Keep these entities separate:
- User/person identity.
- Business account.
- Facility/outlet and its regulator-issued identifiers.
- Cylinder and its registry/verification history.
- Supplier/distributor relationship.
- Product/service listing and price.
- Marketplace order and fulfilment events.
- Payment intent, escrow state, payout and ledger entries.
- Delivery/weight record.
- Compliance check, provider response reference and policy decision.

A business may have multiple facilities. A facility may serve many orders. A cylinder may move between permitted parties. Never flatten these relationships into one verification boolean on a user or seller document.

## 5. Trust, compliance and safety boundaries

- NMDPRA remains the authority for the licensing decisions it owns.
- NCRP remains the authority for the registry information and cylinder rules it owns.
- OGas records and applies only documented, authorised verification outcomes.
- A registry lookup does not by itself prove safe handling, correct weight, lawful facility operation or product quality.
- A seller's informal market presence does not waive licensing or safety requirements. OGas should help legitimate small businesses understand and transition to lawful operating models; it must not facilitate prohibited decanting or misrepresent an unlicensed facility as approved.
- Do not route orders to a facility or service model that the applicable rules prohibit.
- When official data is unavailable or ambiguous, use pending/manual review rather than auto-approval.

## 6. Marketplace economics and ledger requirements

The commercial rule currently specified by the business is a 5% seller-paid commission on OGas-originated marketplace orders, including cash/pay-on-collection orders. This is not permission to charge commission on independent physical-shop walk-ins.

Before enabling or changing fee collection, implement and test:
- Order-level commission calculation and immutable fee basis.
- Commission receivable ledger for cash/split transactions.
- Collection, settlement and reconciliation records.
- Seller statements showing gross order value, fees, amounts paid online, cash collected and outstanding balances.
- Refund, cancellation, dispute and adjustment entries.
- Idempotency and audit history for every financial transition.

Do not simply deduct the entire commission from the online payment when part of the sale is paid in cash. Do not represent a ledger receivable as money already collected.

## 7. Rollout metrics

Measure actual marketplace health rather than registrations alone:
- Active, eligible sellers by city/coverage area.
- Active facilities with current verification outcomes.
- Active suppliers and distributors with confirmed commercial terms.
- Search-to-order conversion.
- Completed and repeat paid orders.
- Order fulfilment and cancellation rates.
- On-time fulfilment and dispute rates.
- Payment, escrow, payout and cash reconciliation accuracy.
- Cost to acquire and activate a seller and buyer.
- Share of orders with complete, auditable fulfilment records.

## 8. Immediate delivery priorities

1. Protect existing live buyer and seller ordering while resolving known security and payment-readiness blockers.
2. Reconcile the open production-hardening work with the latest main branch; do not merge a dirty/conflicting branch.
3. Complete a unified, tested order/payment/escrow/cash/commission ledger before expanding financial flows.
4. Keep the NCRP and NMDPRA provider adapters separate, server-only and driven by official specifications.
5. Build facility-level seller onboarding and a manual-review operations process.
6. Add supplier/distributor profiles and enquiry/quote workflows as a low-risk first commercial network feature.
7. Confirm the actual Vercel production branch, Firebase project, Paystack webhook destination and release/rollback procedure before production changes.
8. Pilot one city/cluster with repeat completed transactions, then expand based on measured seller supply and fulfilment reliability.

## 9. What OGas must not claim prematurely

Do not claim:
- Nationwide live coverage before sellers and fulfilment are active in those locations.
- Direct depot or plant integration before technical and commercial agreements exist.
- NCRP/NMDPRA approval or live API integration before written authorisation and successful production UAT.
- Guaranteed cylinder safety based only on a registry check.
- Verified weight if the platform only stores a seller-entered declaration.
- Credit availability before a financing partner approves the product and underwriting process.

**North-star outcome:** a trusted digital network where an eligible buyer can discover and transact with an appropriate seller, and where suppliers, distributors and retailers can progressively use OGas to find counterparties and manage commercial orders with auditable records.
