# Shiprocket first live test — 66801ae9

- Started: 2026-11-15T06:08:21.261Z
- Branch: integration
- HEAD: 5864426b4d505b6283973315116ecd3b697e2fcc

## Timeline

- 2026-11-15T06:08:21.261Z **preflight** — {"ok":true}

## Warnings

- Historical route comparison quotes are indicative only; this preflight used a fresh serviceability response.

## Errors

- SHIPROCKET_PICKUP_LOCATION is not configured.
- Route is not bookable under current policy and production eligibility.

## Provider API calls

- 2026-11-15T06:08:26.295Z GET /v1/external/account/details/wallet-balance status=200 correlation=first-live-66801ae9-preflight
- 2026-11-15T06:08:27.352Z GET /v1/external/courier/serviceability status=200 correlation=first-live-66801ae9-preflight

## Webhook events
