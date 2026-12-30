# Refund reconciliation runbook

## Purpose

Refunds whose gateway outcome was ambiguous (timeout, network error, 5xx,
unparseable response, duplicate refund id conflict) stay `PENDING` and keep
their reserved capacity. The reconciliation scheduler periodically asks the
payment gateway for their authoritative status.

Ambiguous outcomes are **never** marked `FAILED` just because reconciliation
itself failed. Only an explicit gateway `FAILED`/cancelled status releases the
capacity reservation.

## Configuration (backend environment)

| Variable                              | Default   | Meaning                                                     |
| ------------------------------------- | --------- | ----------------------------------------------------------- |
| `REFUND_RECONCILIATION_ENABLED`       | `false`   | Enables the background sweep. Set to `true` in production.  |
| `REFUND_RECONCILIATION_INTERVAL_MS`   | `60000`   | How often the scheduler attempts a sweep.                   |
| `REFUND_RECONCILIATION_BATCH_SIZE`    | `20`      | Max due refunds examined per sweep (clamped to 1..25).      |
| `REFUND_RECONCILIATION_RETRY_BASE_MS` | `60000`   | First backoff delay for an unresolved refund.               |
| `REFUND_RECONCILIATION_RETRY_MAX_MS`  | `3600000` | Maximum backoff delay (exponential: 1x, 2x, 4x ... capped). |
| `REFUND_RECONCILIATION_JOB_LEASE_MS`  | `900000`  | Cross-instance lease for the sweep job.                     |

The scheduler starts with the HTTP server (`src/server.ts`) and stops on
graceful shutdown. Only one instance runs a sweep at a time via the
`ScheduledJobClaim` row (`jobName = 'refund-reconciliation'`); a crashed
instance's claim becomes reclaimable after the lease expires.

## Operational visibility

Structured log events:

- `refund_reconciliation.scheduler_started` / `_stopped` / `_disabled`
- `refund_reconciliation.skipped_locked` (another instance owns the claim)
- `refund_reconciliation.skipped_in_process` (previous sweep still running)
- `refund_reconciliation.scheduler_sweep_completed` (includes `examined`,
  `succeeded`, `failed`, `stillPending`, `errors`, `durationMs`, `batchSize`)
- `refund_reconciliation.sweep_failed` (sweep-level failure, including claim
  acquire/release errors)
- `refund_reconciliation.claim_release_failed`
- `refund_reconciliation_sweep_failed` (per-refund failure; sweep continues)
- `refund_reconciliation_outcome_unknown` (gateway status query still ambiguous;
  includes `attemptsAfter` and `nextReconciliationAt`)

Refund records and admin finance refund DTOs expose:

- `status` (`PENDING` while unresolved)
- `failureCode` / `failureMessage` (e.g. `GATEWAY_OUTCOME_UNKNOWN`)
- `reconciliationAttempts`
- `lastReconciledAt`
- `nextReconciliationAt`

Useful SQL:

```sql
SELECT "id", "paymentId", "status", "failureCode", "reconciliationAttempts",
       "lastReconciledAt", "nextReconciliationAt"
FROM "Refund"
WHERE "status" = 'PENDING'
ORDER BY "nextReconciliationAt" ASC NULLS FIRST;
```

## Failure recovery

- **Gateway outage / repeated reconciliation errors:** refund stays `PENDING`;
  attempts increase and `nextReconciliationAt` backs off exponentially. No
  manual action needed until gateway recovers.
- **Backlog:** raise `REFUND_RECONCILIATION_BATCH_SIZE` (max 25) or lower
  `REFUND_RECONCILIATION_INTERVAL_MS`; avoid bypassing the per-refund backoff.
- **Stuck old `PENDING` refunds:** inspect `failureCode`/`failureMessage`,
  verify the Cashfree refund status manually. If gateway confirms `SUCCESS` or
  `FAILED`, call `paymentService.reconcileRefundStatus(refundId)` (or wait for
  the next sweep once `nextReconciliationAt` is due). Do not directly edit
  refund status in SQL; capacity and ledger invariants are enforced by
  `markRefundSuccessful` / `markRefundFailed`.
- **Late success conflict (`LATE_SUCCESS_EXCEEDS_PAID_AMOUNT`):** manual
  finance reconciliation is required; the webhook is acknowledged and the
  conflict is recorded on the refund instead of silently over-refunding.
- **Scheduler disabled or not running:** `GET /health` still works; check the
  `scheduler_disabled` log and env configuration. The lease row in
  `ScheduledJobClaim` can be inspected if locks appear stuck; expired rows are
  reclaimed automatically.
