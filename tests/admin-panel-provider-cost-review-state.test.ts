import { describe, expect, it } from "vitest";
import {
  createRequestGate,
  initialProviderCostReviewState,
  providerCostReviewReducer,
  runLatestRequest,
  type ProviderCostReviewState,
} from "../../admin-panel/src/provider-cost-review/providerCostReviewState.ts";
import type {
  ProviderCostReviewDetail,
  ProviderCostReviewQueueItem,
  ProviderCostReviewQueueResponse,
} from "../../admin-panel/src/data/providerCostReviewTypes.ts";

type QueueApiResponse =
  | { success: true; data: ProviderCostReviewQueueResponse }
  | { success: false; error?: string };

type DetailApiResponse =
  | { success: true; data: ProviderCostReviewDetail }
  | { success: false; error?: string };

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function queueItem(bookingId: string): ProviderCostReviewQueueItem {
  return {
    bookingId,
    deliveryId: `delivery-${bookingId}`,
    deliveryReference: `REF-${bookingId}`,
    deliveryStatus: "BOOKING",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    reviewAgeMinutes: 10,
    customerConfirmationState: "CONFIRMING",
    providerCode: "SHIPROCKET",
    providerName: "Shiprocket",
    bookingStatus: "PENDING_COST",
    absorptionDecision: null,
    holdReason: null,
    customerApprovedQuoteInr: 100,
    quotedProviderCostInr: null,
    actualProviderFreightInr: null,
    varianceInr: null,
    absorptionCapInr: 28,
    shiprocketOrderId: null,
    shipmentId: null,
    awbCode: null,
    quotedCourierName: null,
    assignedCourierName: null,
    latestTracking: null,
    cancellation: null,
    cancellationProcessing: false,
    queueBucket: "pending_cost",
  };
}

function queueResponse(
  items: ProviderCostReviewQueueItem[],
  total = items.length,
): ProviderCostReviewQueueResponse {
  return {
    items,
    page: 1,
    limit: 20,
    total,
    filter: "all",
    absorptionCapInr: 28,
  };
}

function detailItem(bookingId: string): ProviderCostReviewDetail {
  return {
    ...queueItem(bookingId),
    providerCostSource: null,
    providerCostVerifiedAt: null,
    absorbedAmountInr: null,
    providerCostAudit: null,
    providerCostAuditHistory: [],
    customerRefund: {
      displayState: "NO_PAYMENT",
      prepaid: false,
      paymentAmountInr: null,
      paymentStatus: null,
      paidAt: null,
      refunds: [],
      latestRefund: null,
      summary: "No payment record",
      shiprocketFreightNote: "No refund",
    },
    trackingHistory: [],
    cancellationPath: null,
    actions: {
      reconcileFromStatement: { available: true, reason: null },
      resolveHold: { available: false, reason: "Not needed" },
      adminCancel: { available: false, reason: "Not allowed" },
    },
  };
}

function applyQueueResult(
  state: ProviderCostReviewState,
  result: QueueApiResponse,
  requestVersion: number,
): ProviderCostReviewState {
  if (!result.success) {
    return providerCostReviewReducer(state, {
      type: "QUEUE_LOAD_FAILURE",
      message: result.error ?? "Failed to load review queue.",
      requestVersion,
    });
  }
  return providerCostReviewReducer(state, {
    type: "QUEUE_LOAD_SUCCESS",
    data: result.data,
    requestVersion,
  });
}

function applyDetailResult(
  state: ProviderCostReviewState,
  result: DetailApiResponse,
  requestVersion: number,
): ProviderCostReviewState {
  if (!result.success) {
    return providerCostReviewReducer(state, {
      type: "DETAIL_LOAD_FAILURE",
      message: result.error ?? "Failed to load detail.",
      requestVersion,
    });
  }
  return providerCostReviewReducer(state, {
    type: "DETAIL_LOAD_SUCCESS",
    data: result.data,
    requestVersion,
  });
}

describe("admin-panel provider cost review request state", () => {
  it("loads the initial review queue and exposes loading/error state", async () => {
    expect(initialProviderCostReviewState).toMatchObject({
      filter: "all",
      page: 1,
      items: [],
      total: 0,
      loading: true,
      loadError: null,
    });

    const gate = createRequestGate();
    const pending = deferred<QueueApiResponse>();
    const requestVersion = initialProviderCostReviewState.queueRequestVersion;
    let state = initialProviderCostReviewState;

    const request = runLatestRequest(
      gate,
      () => pending.promise,
      (result) => {
        state = applyQueueResult(state, result, requestVersion);
      },
    );

    expect(state.loading).toBe(true);
    pending.resolve({
      success: true,
      data: queueResponse([queueItem("booking-a")], 1),
    });
    await request;

    expect(state).toMatchObject({
      loading: false,
      loadError: null,
      total: 1,
      absorptionCapInr: 28,
    });
    expect(state.items).toHaveLength(1);
    expect(state.items[0]?.bookingId).toBe("booking-a");
  });

  it("resets pagination and triggers a new request when filters change", () => {
    let state = providerCostReviewReducer(initialProviderCostReviewState, {
      type: "QUEUE_LOAD_SUCCESS",
      data: queueResponse([queueItem("booking-a")], 40),
      requestVersion: 0,
    });
    state = providerCostReviewReducer(state, {
      type: "PAGE_CHANGED",
      page: 2,
    });
    expect(state).toMatchObject({
      page: 2,
      loading: true,
      loadError: null,
      queueRequestVersion: 1,
    });

    state = providerCostReviewReducer(state, {
      type: "FILTER_CHANGED",
      filter: "on_hold",
    });
    expect(state).toMatchObject({
      filter: "on_hold",
      page: 1,
      loading: true,
      loadError: null,
      queueRequestVersion: 2,
    });

    // Selecting the already-active filter at page 1 does not send a duplicate request.
    const unchanged = providerCostReviewReducer(state, {
      type: "FILTER_CHANGED",
      filter: "on_hold",
    });
    expect(unchanged).toBe(state);
  });

  it("clears stale detail on rapid selection changes and avoids duplicate reselection requests", () => {
    let state = providerCostReviewReducer(initialProviderCostReviewState, {
      type: "SELECT_BOOKING",
      bookingId: "booking-a",
    });
    expect(state).toMatchObject({
      selectedBookingId: "booking-a",
      detail: null,
      detailLoading: true,
      detailError: null,
    });
    state = providerCostReviewReducer(state, {
      type: "DETAIL_LOAD_SUCCESS",
      data: detailItem("booking-a"),
      requestVersion: state.detailRequestVersion,
    });
    expect(state.detail?.bookingId).toBe("booking-a");
    expect(state.detailLoading).toBe(false);

    // Selecting another booking clears the previous detail immediately.
    state = providerCostReviewReducer(state, {
      type: "SELECT_BOOKING",
      bookingId: "booking-b",
    });
    expect(state).toMatchObject({
      selectedBookingId: "booking-b",
      detail: null,
      detailLoading: true,
      detailError: null,
    });

    // Re-selecting the same booking does not trigger a duplicate detail request.
    const sameSelection = providerCostReviewReducer(state, {
      type: "SELECT_BOOKING",
      bookingId: "booking-b",
    });
    expect(sameSelection).toBe(state);
  });

  it("ignores an older detail response that arrives after a newer selection response", async () => {
    let state = providerCostReviewReducer(initialProviderCostReviewState, {
      type: "SELECT_BOOKING",
      bookingId: "booking-a",
    });
    const versionA = state.detailRequestVersion;
    const gate = createRequestGate();
    const pendingA = deferred<DetailApiResponse>();

    // Effect for booking A starts and captures its request version.
    const requestA = runLatestRequest(
      gate,
      () => pendingA.promise,
      (result) => {
        state = applyDetailResult(state, result, versionA);
      },
    );

    // User rapidly selects booking B; effect cleanup invalidates A's gate.
    state = providerCostReviewReducer(state, {
      type: "SELECT_BOOKING",
      bookingId: "booking-b",
    });
    gate.invalidate();

    const versionB = state.detailRequestVersion;
    const pendingB = deferred<DetailApiResponse>();
    const requestB = runLatestRequest(
      gate,
      () => pendingB.promise,
      (result) => {
        state = applyDetailResult(state, result, versionB);
      },
    );

    pendingB.resolve({ success: true, data: detailItem("booking-b") });
    await requestB;
    expect(state.detail?.bookingId).toBe("booking-b");
    expect(state.detailLoading).toBe(false);

    // Older A response arrives after B and is ignored by both gate and reducer.
    pendingA.resolve({ success: true, data: detailItem("booking-a") });
    await requestA;
    expect(state.detail?.bookingId).toBe("booking-b");

    // Even if an old response reaches the reducer, its requestVersion is stale.
    const afterStaleReplay = providerCostReviewReducer(state, {
      type: "DETAIL_LOAD_SUCCESS",
      data: detailItem("booking-a"),
      requestVersion: versionA,
    });
    expect(afterStaleReplay).toBe(state);
  });

  it("handles queue/detail failure and retries without accepting stale failures", () => {
    let state = providerCostReviewReducer(initialProviderCostReviewState, {
      type: "QUEUE_LOAD_FAILURE",
      message: "Queue unavailable",
      requestVersion: 0,
    });
    expect(state).toMatchObject({
      loading: false,
      loadError: "Queue unavailable",
      items: [],
      total: 0,
    });

    state = providerCostReviewReducer(state, { type: "QUEUE_RETRY" });
    expect(state).toMatchObject({
      loading: true,
      loadError: null,
      queueRequestVersion: 1,
    });

    // A late failure from the previous request cannot overwrite the retry.
    const afterOldFailure = providerCostReviewReducer(state, {
      type: "QUEUE_LOAD_FAILURE",
      message: "Old failure",
      requestVersion: 0,
    });
    expect(afterOldFailure).toBe(state);

    state = providerCostReviewReducer(state, {
      type: "QUEUE_LOAD_SUCCESS",
      data: queueResponse([queueItem("booking-a")], 1),
      requestVersion: 1,
    });
    expect(state).toMatchObject({
      loading: false,
      loadError: null,
      total: 1,
    });

    state = providerCostReviewReducer(state, {
      type: "SELECT_BOOKING",
      bookingId: "booking-a",
    });
    const firstDetailVersion = state.detailRequestVersion;
    state = providerCostReviewReducer(state, {
      type: "DETAIL_LOAD_FAILURE",
      message: "Detail unavailable",
      requestVersion: firstDetailVersion,
    });
    expect(state).toMatchObject({
      detail: null,
      detailLoading: false,
      detailError: "Detail unavailable",
    });

    state = providerCostReviewReducer(state, { type: "DETAIL_RETRY" });
    expect(state).toMatchObject({
      detailLoading: true,
      detailError: null,
      detailRequestVersion: firstDetailVersion + 1,
    });
    expect(
      providerCostReviewReducer(state, {
        type: "DETAIL_LOAD_FAILURE",
        message: "Old detail failure",
        requestVersion: firstDetailVersion,
      }),
    ).toBe(state);
    state = providerCostReviewReducer(state, {
      type: "DETAIL_LOAD_SUCCESS",
      data: detailItem("booking-a"),
      requestVersion: state.detailRequestVersion,
    });
    expect(state.detail?.bookingId).toBe("booking-a");
    expect(state.detailLoading).toBe(false);
  });

  it("does not apply a result after unmount or effect cleanup", async () => {
    const gate = createRequestGate();
    const pending = deferred<QueueApiResponse>();
    let applied = false;

    const request = runLatestRequest(
      gate,
      () => pending.promise,
      () => {
        applied = true;
      },
    );

    // Simulates React effect cleanup on component unmount.
    gate.invalidate();
    pending.resolve({
      success: true,
      data: queueResponse([queueItem("booking-a")], 1),
    });
    await request;

    expect(applied).toBe(false);
  });

  it("action refresh updates queue and selected detail request versions while preserving detail during reload", () => {
    let state = providerCostReviewReducer(initialProviderCostReviewState, {
      type: "QUEUE_LOAD_SUCCESS",
      data: queueResponse([queueItem("booking-a")], 1),
      requestVersion: 0,
    });
    state = providerCostReviewReducer(state, {
      type: "SELECT_BOOKING",
      bookingId: "booking-a",
    });
    state = providerCostReviewReducer(state, {
      type: "DETAIL_LOAD_SUCCESS",
      data: detailItem("booking-a"),
      requestVersion: state.detailRequestVersion,
    });
    const queueVersionBefore = state.queueRequestVersion;
    const detailVersionBefore = state.detailRequestVersion;

    const refreshed = providerCostReviewReducer(state, {
      type: "ACTION_REFRESH_STARTED",
    });
    expect(refreshed).toMatchObject({
      loading: true,
      loadError: null,
      queueRequestVersion: queueVersionBefore + 1,
      detailLoading: true,
      detailError: null,
      detailRequestVersion: detailVersionBefore + 1,
      selectedBookingId: "booking-a",
    });
    expect(refreshed.detail?.bookingId).toBe("booking-a");

    // Responses from pre-refresh requests are ignored.
    expect(
      providerCostReviewReducer(refreshed, {
        type: "QUEUE_LOAD_FAILURE",
        message: "stale queue",
        requestVersion: queueVersionBefore,
      }),
    ).toBe(refreshed);
    expect(
      providerCostReviewReducer(refreshed, {
        type: "DETAIL_LOAD_FAILURE",
        message: "stale detail",
        requestVersion: detailVersionBefore,
      }),
    ).toBe(refreshed);

    let updated = providerCostReviewReducer(refreshed, {
      type: "QUEUE_LOAD_SUCCESS",
      data: queueResponse([queueItem("booking-b")], 1),
      requestVersion: refreshed.queueRequestVersion,
    });
    updated = providerCostReviewReducer(updated, {
      type: "DETAIL_LOAD_SUCCESS",
      data: detailItem("booking-b"),
      requestVersion: updated.detailRequestVersion,
    });
    expect(updated.loading).toBe(false);
    expect(updated.detailLoading).toBe(false);
    expect(updated.items[0]?.bookingId).toBe("booking-b");
    expect(updated.detail?.bookingId).toBe("booking-b");

    const withoutSelection = providerCostReviewReducer(
      providerCostReviewReducer(initialProviderCostReviewState, {
        type: "QUEUE_LOAD_SUCCESS",
        data: queueResponse([], 0),
        requestVersion: 0,
      }),
      { type: "ACTION_REFRESH_STARTED" },
    );
    expect(withoutSelection).toMatchObject({
      loading: true,
      detailLoading: false,
      detailRequestVersion: 0,
    });
  });
});
