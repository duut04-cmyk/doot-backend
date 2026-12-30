import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { WaitlistController } from "../src/modules/waitlist/waitlist.controller.js";
import { WaitlistService } from "../src/modules/waitlist/waitlist.service.js";
import { InMemoryWaitlistRegistrationRepository } from "./helpers/in-memory-waitlist-registration-repository.js";

describe("Public waitlist policy endpoint", () => {
  it("returns canonical machine-readable and IST display policy without authentication", async () => {
    const repository = new InMemoryWaitlistRegistrationRepository();
    const service = new WaitlistService(
      repository,
      () => new Date("2026-12-15T10:00:00.000Z"),
    );
    const app = createApp({
      waitlistController: new WaitlistController(service),
      exposeSwagger: false,
    });

    const response = await request(app).get("/api/v1/waitlist/policy");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      success: true,
      data: {
        timeZone: "Asia/Kolkata",
        launchAt: "2027-01-12T18:30:00.000Z",
        registrationCutoffAt: "2027-01-12T18:29:59.000Z",
        promotionStartsAt: "2027-01-12T18:30:00.000Z",
        promotionEndsAt: "2027-04-12T18:30:00.000Z",
        promotionFeePercent: 5,
        regularPlatformFeeDefaultPercent: 10,
        gstPercent: 18,
        display: {
          launchDate: "January 13, 2027",
          launchDateTimeIst: "January 13, 2027, 00:00:00 IST",
          cutoffDateTimeIst: "January 12, 2027, 23:59:59 IST",
          promotionPeriodIst: "January 13, 2027 through April 12, 2027 inclusive IST",
        },
      },
    });
  });
});
