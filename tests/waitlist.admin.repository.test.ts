import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = {
  id: string;
  confirmationEmailStatus: "PENDING" | "SENDING" | "SENT" | "FAILED";
  confirmationEmailErrorCode: string | null;
};

const state = vi.hoisted(() => ({
  row: null as Row | null,
  campaignCount: 0,
  reconciliationCount: 0,
  deleteError: null as Error | null,
}));

const tx = vi.hoisted(() => ({
  $executeRaw: vi.fn(async () => 1),
  waitlistRegistration: {
    findUnique: vi.fn(async () => state.row),
    delete: vi.fn(async () => {
      if (state.deleteError) throw state.deleteError;
      return { id: "deleted" };
    }),
  },
  launchCampaignRecipient: {
    count: vi.fn(async () => state.campaignCount),
  },
  waitlistConfirmationReconciliationEvent: {
    count: vi.fn(async () => state.reconciliationCount),
  },
}));

vi.mock("../src/config/database.js", () => ({
  getPrismaClient: () => ({
    $transaction: async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx),
  }),
}));

import { PrismaWaitlistAdminRepository } from "../src/modules/waitlist/waitlist.admin.repository.js";

const REGISTRATION_ID = "00000000-0000-4000-8000-000000000001";

describe("PrismaWaitlistAdminRepository.deleteRegistration", () => {
  beforeEach(() => {
    state.row = {
      id: REGISTRATION_ID,
      confirmationEmailStatus: "PENDING",
      confirmationEmailErrorCode: null,
    };
    state.campaignCount = 0;
    state.reconciliationCount = 0;
    state.deleteError = null;
    vi.clearAllMocks();
  });

  it("deletes an ordinary pending registration by id", async () => {
    const repository = new PrismaWaitlistAdminRepository();
    await expect(repository.deleteRegistration(REGISTRATION_ID)).resolves.toEqual({
      outcome: "DELETED",
    });
    expect(tx.waitlistRegistration.delete).toHaveBeenCalledWith({
      where: { id: REGISTRATION_ID },
    });
  });

  it("returns NOT_FOUND when no row exists", async () => {
    state.row = null;
    const repository = new PrismaWaitlistAdminRepository();
    await expect(repository.deleteRegistration(REGISTRATION_ID)).resolves.toEqual({
      outcome: "NOT_FOUND",
    });
  });

  it("blocks deletion while confirmation submission is SENDING", async () => {
    state.row = {
      id: REGISTRATION_ID,
      confirmationEmailStatus: "SENDING",
      confirmationEmailErrorCode: null,
    };
    const repository = new PrismaWaitlistAdminRepository();
    await expect(repository.deleteRegistration(REGISTRATION_ID)).resolves.toEqual({
      outcome: "BLOCKED_IN_FLIGHT",
    });
    expect(tx.waitlistRegistration.delete).not.toHaveBeenCalled();
  });

  it.each([
    "EMAIL_DELIVERY_AMBIGUOUS",
    "EMAIL_DELIVERY_TIMEOUT_AMBIGUOUS",
    "EMAIL_DELIVERY_ACCEPTED_PERSISTENCE_FAILED",
    "EMAIL_DELIVERY_CONCURRENT_IDEMPOTENT_AMBIGUOUS",
    "EMAIL_DELIVERY_PAYLOAD_MISMATCH",
    "EMAIL_DELIVERY_IDEMPOTENCY_WINDOW_EXPIRED",
    "EMAIL_DELIVERY_LEGACY_REVIEW_REQUIRED",
  ])(
    "blocks deletion for reconciliation/action-required code %s",
    async (errorCode) => {
      state.row = {
        id: REGISTRATION_ID,
        confirmationEmailStatus: "FAILED",
        confirmationEmailErrorCode: errorCode,
      };
      const repository = new PrismaWaitlistAdminRepository();
      await expect(repository.deleteRegistration(REGISTRATION_ID)).resolves.toEqual({
        outcome: "BLOCKED_RECONCILIATION",
      });
      expect(tx.waitlistRegistration.delete).not.toHaveBeenCalled();
    },
  );

  it("returns HAS_CAMPAIGN_RECIPIENTS when linked to a campaign", async () => {
    state.campaignCount = 1;
    const repository = new PrismaWaitlistAdminRepository();
    await expect(repository.deleteRegistration(REGISTRATION_ID)).resolves.toEqual({
      outcome: "HAS_CAMPAIGN_RECIPIENTS",
    });
  });

  it("returns HAS_RECONCILIATION_HISTORY when immutable audit history exists", async () => {
    state.reconciliationCount = 1;
    const repository = new PrismaWaitlistAdminRepository();
    await expect(repository.deleteRegistration(REGISTRATION_ID)).resolves.toEqual({
      outcome: "HAS_RECONCILIATION_HISTORY",
    });
  });

  it("rethrows unexpected Prisma errors", async () => {
    state.deleteError = Object.assign(new Error("Prisma error P1001"), {
      code: "P1001",
    });
    const repository = new PrismaWaitlistAdminRepository();
    await expect(repository.deleteRegistration(REGISTRATION_ID)).rejects.toMatchObject({
      code: "P1001",
    });
  });
});
