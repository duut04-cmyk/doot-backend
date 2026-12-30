import { describe, expect, it, vi } from "vitest";
import { WaitlistService } from "../src/modules/waitlist/waitlist.service.js";
import { WaitlistDirectConfirmationEmailDelivery } from "../src/modules/waitlist/waitlist.direct-email.service.js";
import { InMemoryWaitlistRegistrationRepository } from "./helpers/in-memory-waitlist-registration-repository.js";

const NOW = new Date("2026-12-15T10:00:00.000Z");

function harness(settings: {
  registrationEnabled: boolean;
  confirmationEmailsEnabled: boolean;
}) {
  const repository = new InMemoryWaitlistRegistrationRepository();
  const send = vi.fn(async () => ({ providerMessageId: "msg-toggle-1" }));
  const delivery = new WaitlistDirectConfirmationEmailDelivery(
    repository,
    { sendWaitlistConfirmationEmail: send },
    () => NOW,
  );
  const service = new WaitlistService(
    repository,
    () => NOW,
    { getSettings: async () => settings },
    delivery,
  );
  return { repository, send, service };
}

describe("Phase 24 registration and confirmation email toggles", () => {
  it("rejects registration with 410 when admin has closed the waitlist", async () => {
    const { service, repository, send } = harness({
      registrationEnabled: false,
      confirmationEmailsEnabled: true,
    });
    await expect(
      service.register({ name: "Closed User", email: "closed@example.com" }),
    ).rejects.toMatchObject({
      statusCode: 410,
      code: "WAITLIST_REGISTRATION_CLOSED",
    });
    expect(repository.registrations.size).toBe(0);
    expect(send).not.toHaveBeenCalled();
  });

  it("saves registration but skips confirmation email when emails are disabled", async () => {
    const { service, repository, send } = harness({
      registrationEnabled: true,
      confirmationEmailsEnabled: false,
    });
    const result = await service.register({
      name: "Paused Email",
      email: "paused@example.com",
    });
    expect(result.data).toEqual({
      status: "REGISTERED",
      confirmationEmail: "NOT_SENT",
    });
    expect(send).not.toHaveBeenCalled();
    const registration = repository.registrations.get("paused@example.com")!;
    expect(registration.confirmationEmailStatus).toBe("FAILED");
    expect(registration.confirmationEmailErrorCode).toBe(
      "WAITLIST_CONFIRMATION_EMAIL_ADMIN_DISABLED",
    );
  });

  it("checks registration openness before cutoff and keeps separate email toggle behavior", async () => {
    const { service, send } = harness({
      registrationEnabled: true,
      confirmationEmailsEnabled: true,
    });
    const result = await service.register({
      name: "Open User",
      email: "open@example.com",
    });
    expect(result.data).toEqual({
      status: "REGISTERED",
      confirmationEmail: "ACCEPTED",
    });
    expect(send).toHaveBeenCalledTimes(1);
  });
});
