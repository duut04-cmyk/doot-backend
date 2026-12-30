import { describe, expect, it } from "vitest";
import adminNextConfig from "../../admin-panel/next.config.ts";

describe("admin-panel security headers", () => {
  it("configures strict CSP, frame-ancestors none, Referrer-Policy, and HSTS", async () => {
    const rules = await adminNextConfig.headers!();
    expect(rules[0]?.source).toBe("/:path*");
    const headers = new Map(
      (rules[0]?.headers ?? []).map((header) => [header.key, header.value]),
    );

    const csp = headers.get("Content-Security-Policy") ?? "";
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("connect-src 'self'");
    expect(csp).toContain("frame-src 'none'");
    expect(headers.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(headers.get("Strict-Transport-Security")).toContain("max-age=31536000");
    expect(headers.get("X-Frame-Options")).toBe("DENY");
  });
});
