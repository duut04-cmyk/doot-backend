import { describe, expect, it, vi } from "vitest";
import { WaitlistCampaignService } from "../src/modules/waitlist/waitlist.campaign.service.js";
import { InMemoryWaitlistCampaignRepository } from "./helpers/in-memory-waitlist-campaign-repository.js";
import { makeWaitlistRegistrationRecord } from "./helpers/in-memory-waitlist-admin-repository.js";

describe("Phase 24 admin-triggered campaign delivery", () => {
  function setup(send = vi.fn(async () => ({ providerMessageId: "campaign-msg-1" }))) {
    const registrations = [
      makeWaitlistRegistrationRecord({
        name: "Eligible Person",
        email: "eligible@example.com",
        status: "REGISTERED",
        eligibilityStatus: "ELIGIBLE",
        registeredAt: new Date("2026-12-20T10:00:00.000Z"),
      }),
    ];
    const repository = new InMemoryWaitlistCampaignRepository(registrations);
    let now = new Date("2027-01-14T10:00:00.000Z");
    const service = new WaitlistCampaignService(repository, () => now, {
      sendWaitlistCampaignEmail: send,
    });
    return {
      service,
      repository,
      send,
      setNow: (value: Date) => {
        now = value;
      },
    };
  }

  it("delivers recipients immediately from the admin start action without a worker", async () => {
    const { service, repository, send } = setup();
    const created = await service.createCampaign({
      adminUserId: "admin-1",
      body: { name: "Launch note", subject: "Doot launches", body: "Hello waitlist" },
    });
    const started = await service.startCampaign(created.data.id);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "eligible@example.com",
        campaignId: created.data.id,
        campaignName: "Launch note",
        body: "Hello waitlist",
        subject: "Doot launches",
      }),
    );
    expect(started.data.status).toBe("COMPLETED");
    const recipients = [...repository.recipients.values()];
    expect(recipients).toHaveLength(1);
    expect(recipients[0]).toMatchObject({
      status: "SENT",
      attempts: 1,
      providerMessageId: "campaign-msg-1",
    });
  });

  it("does not duplicate recipients or resend on repeated start", async () => {
    const { service, send } = setup();
    const created = await service.createCampaign({
      adminUserId: "admin-1",
      body: { name: "Launch note", subject: "Doot launches", body: "Hello" },
    });
    await service.startCampaign(created.data.id);
    const second = await service.startCampaign(created.data.id);
    expect(second.data.alreadyStarted).toBe(true);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("persists failed recipient delivery and retries via authenticated service operation", async () => {
    const send = vi
      .fn()
      .mockRejectedValueOnce(new Error("provider down"))
      .mockResolvedValueOnce({ providerMessageId: "campaign-msg-2" });
    const { service, repository } = setup(send);
    const created = await service.createCampaign({
      adminUserId: "admin-1",
      body: { name: "Launch note", subject: "Doot launches", body: "Hello" },
    });
    const started = await service.startCampaign(created.data.id);
    expect(started.data.status).toBe("COMPLETED_WITH_FAILURES");
    expect([...repository.recipients.values()][0]).toMatchObject({
      status: "FAILED",
      attempts: 1,
    });
    const retried = await service.retryFailedCampaignRecipients(created.data.id);
    expect(retried.data.requeuedCount).toBe(1);
    expect(retried.data.status).toBe("COMPLETED");
    expect([...repository.recipients.values()][0]).toMatchObject({
      status: "SENT",
      attempts: 1,
      providerMessageId: "campaign-msg-2",
    });
    expect(send).toHaveBeenCalledTimes(2);
  });
});
