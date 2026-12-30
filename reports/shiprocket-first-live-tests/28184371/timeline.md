# Shiprocket first live test — 28184371

- Started: 2026-11-15T08:27:06.333Z
- Branch: integration
- HEAD: 5864426b4d505b6283973315116ecd3b697e2fcc

## Timeline

- 2026-11-15T08:27:06.333Z **preflight** — {"ok":true}

## Warnings

- Historical route comparison quotes are indicative only; this preflight used a fresh serviceability response.

## Errors

- SHIPROCKET_PICKUP_LOCATION is not configured.
- Route is not bookable under current policy and production eligibility.

## Provider API calls

- 2026-11-15T08:27:10.983Z GET /v1/external/account/details/wallet-balance status=200 correlation=first-live-28184371-preflight
- 2026-11-15T08:27:11.855Z GET /v1/external/courier/serviceability status=200 correlation=first-live-28184371-preflight

## Webhook events
