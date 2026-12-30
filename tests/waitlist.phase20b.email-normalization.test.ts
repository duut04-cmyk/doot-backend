import { describe, expect, it } from "vitest";
import { registerWaitlistSchema } from "../src/modules/waitlist/waitlist.schema.js";
import {
  isValidWaitlistRecipientEmail,
  normalizeWaitlistEmail,
} from "../src/modules/waitlist/waitlist.policy.js";

describe("Phase 20B canonical waitlist email normalization", () => {
  it("trims and lowercases uppercase/mixed-case addresses consistently", () => {
    expect(normalizeWaitlistEmail("CUSTOMER@EXAMPLE.COM")).toBe("customer@example.com");
    expect(normalizeWaitlistEmail("  Customer.Mixed@Example.COM  ")).toBe(
      "customer.mixed@example.com",
    );
    expect(normalizeWaitlistEmail("\tUSER@Example.COM\n")).toBe("user@example.com");
  });

  it("preserves provider-specific plus suffixes and dots without provider transformations", () => {
    expect(normalizeWaitlistEmail("  User.Name+Tag@Example.COM ")).toBe(
      "user.name+tag@example.com",
    );
    expect(normalizeWaitlistEmail("username+other@example.com")).toBe(
      "username+other@example.com",
    );
    expect(normalizeWaitlistEmail("username@example.com")).not.toBe(
      normalizeWaitlistEmail("user.name@example.com"),
    );
    expect(normalizeWaitlistEmail("user+tag@example.com")).not.toBe(
      normalizeWaitlistEmail("user@example.com"),
    );
  });

  it("validates syntax through the public registration schema and recipient guard", () => {
    for (const malformed of [
      "",
      "   ",
      "not-an-email",
      "a@b",
      "@example.com",
      "a b@example.com",
    ]) {
      expect(() => normalizeWaitlistEmail(malformed)).not.toThrow();
      expect(
        registerWaitlistSchema.safeParse({
          name: "Valid Name",
          email: malformed,
        }).success,
      ).toBe(false);
      expect(isValidWaitlistRecipientEmail(malformed)).toBe(false);
    }

    const valid = registerWaitlistSchema.parse({
      name: "  Valid Name  ",
      email: "  User+Tag@Example.COM ",
      source: "WAITLIST_PAGE",
    });
    expect(valid).toEqual({
      name: "Valid Name",
      email: "user+tag@example.com",
      source: "WAITLIST_PAGE",
    });
    expect(isValidWaitlistRecipientEmail("user+tag@example.com")).toBe(true);
    expect(isValidWaitlistRecipientEmail(" user@example.com")).toBe(false);
  });

  it("keeps distinct valid addresses distinct after normalization", () => {
    const a = normalizeWaitlistEmail("Alpha@Example.COM");
    const b = normalizeWaitlistEmail("Beta@Example.COM");
    const plus = normalizeWaitlistEmail("alpha+waitlist@example.com");
    expect(new Set([a, b, plus]).size).toBe(3);
  });
});
