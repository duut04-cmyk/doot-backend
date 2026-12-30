# Shiprocket first live test — f08f2737

- Started: 2026-11-15T06:12:03.008Z
- Branch: integration
- HEAD: 5864426b4d505b6283973315116ecd3b697e2fcc

## Timeline

- 2026-11-15T06:12:03.008Z **preflight** — {"ok":true}

## Warnings

- Indicative hyperlocal quotes (for example historical INR 105) do not guarantee the courier Shiprocket assigns when courier_id is omitted. Inspect order details after assignment.
- Production orchestration eligibility is unchanged; this permission applies only to explicitly gated controlled live tests.
- Historical route comparison quotes are indicative only; this preflight used a fresh serviceability response.

## Errors

- SHIPROCKET_PICKUP_LOCATION is not configured.
- Default courier assignment is permitted only under ALLOW_PROVIDER_DEFAULT_ASSIGN with explicit live book confirmations.

## Provider API calls

- 2026-11-15T06:12:08.279Z GET /v1/external/account/details/wallet-balance status=200 correlation=first-live-f08f2737-preflight
- 2026-11-15T06:12:09.372Z GET /v1/external/courier/serviceability status=200 correlation=first-live-f08f2737-preflight

## Webhook events
