# Phase 5.65 — Production Budgeting, Cost Tracking & Resource Optimization

## Delivered
- Festival-scoped USD budget allocations by category.
- Cost ledger supporting estimates, committed costs, paid costs and voided entries.
- Categories for crew/labor, equipment rental, studio operations, travel, post-production, marketing and other.
- Quantity × unit-cost calculation performed by a generated database column.
- Optional links to a festival program schedule and Phase 5.64 resource reservation.
- Dashboard totals for planned budget, committed/paid actuals, estimates and remaining budget.
- Category variance and program cost breakdowns, plus a void action that preserves ledger history.
- Realtime refresh when budgets or cost entries change.

## Access control
Both tables have RLS enabled. Festival staff can read; festival owners and director, technical director, producer and stage manager roles can create and manage finance records. Anonymous access is revoked. A database trigger rejects schedule and reservation references from a different festival.

## Accounting semantics and limitations
Only committed and paid entries count as actual spend. Estimates are shown separately; void entries are excluded. Budgets and expenses are USD only. This is an operational planning ledger, not audited accounting. Taxes, payroll, invoices, payment processing, accounting exports and bank integration are not included. No sample financial data is seeded; production leads enter actual figures.
