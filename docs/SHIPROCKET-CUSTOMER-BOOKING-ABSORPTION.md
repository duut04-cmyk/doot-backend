# Shiprocket customer booking + ₹28 cost absorption (Stage 3L.6)

## Status

Implementation is present. **Live booking remains disabled.**

Required defaults after deploy:

```bash
SHIPROCKET_BOOKING_ENABLED=false
SHIPROCKET_CUSTOMER_NAME_RATE_BOOKING_ENABLED=false
SHIPROCKET_PROVIDER_COST_ABSORPTION_MAX_INR=28
SHIPROCKET_AWB_COURIER_POLICY=ALLOW_PROVIDER_DEFAULT_ASSIGN
```

Do **not** enable `SHIPROCKET_BOOKING_ENABLED` or `SHIPROCKET_CUSTOMER_NAME_RATE_BOOKING_ENABLED` without a separate live-booking approval.

## Product rules

- Shiprocket is the only logistics provider.
- Customer pays Doot-approved Cashfree amount (PAID before booking).
- Never auto-surcharge the customer when provider freight is higher.
- Doot absorbs provider-cost variance up to `SHIPROCKET_PROVIDER_COST_ABSORPTION_MAX_INR` (approved initial: **28**).
- Above-cap → operator `HOLD` (no customer BOOKED success).
- Missing freight → `PENDING_COST` / `PENDING_CHARGE` (never treat missing as ₹0).

## Eligibility

When `SHIPROCKET_CUSTOMER_NAME_RATE_BOOKING_ENABLED=true`:

- Hyperlocal quotes with `courier_name` + positive `rates` may be customer-ELIGIBLE without numeric `courier_id`.
- Requires `ALLOW_PROVIDER_DEFAULT_ASSIGN` and a valid non-negative absorption cap.
- Synthetic quote ids are never passed as `courier_id`.

## AWB

Default assign body is `{ shipment_id }` when no numeric courier id exists.

## Charge sources

1. Order-show `data.awb_data.charges.freight_charges` (near-real-time booked freight candidate).
2. Account statement `GET /v1/external/account/details/statement` debit/credit by AWB.
3. Never use wallet balance delta.

## Admin

- Delivery history shows customer payable, quoted/actual freight, variance, absorption, AWB, courier, hold reason.
- `GET /api/v1/admin/provider-cost/review-queue`
- `POST /api/v1/admin/provider-cost/:bookingId/reconcile-statement` `{ reason }`
- `POST /api/v1/admin/provider-cost/:bookingId/resolve-hold` `{ reason, absorbException: true }`

## Migration

`prisma/migrations/20261122120000_provider_cost_absorption/` — create/apply only on approved environments. Do not run against production without approval.

## First live booking (separate approval)

1. Disposable/dedicated DB + identity guards.
2. Apply migration.
3. Set absorption cap to `28`, AWB policy to `ALLOW_PROVIDER_DEFAULT_ASSIGN`.
4. Enable `SHIPROCKET_BOOKING_ENABLED` only for that environment.
5. Enable `SHIPROCKET_CUSTOMER_NAME_RATE_BOOKING_ENABLED` only after operator dry-run of quote → pay → book path.
6. Keep production flags false until signed off.
