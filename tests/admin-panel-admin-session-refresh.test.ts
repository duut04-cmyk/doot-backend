import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseBackendJson } from "../../admin-panel/src/lib/backendClient.ts";
import {
  refreshAdminSessionSingleFlight,
  refreshAdminSessionWithToken,
  resetAdminRefreshStateForTests,
} from "../../admin-panel/src/lib/auth/adminRefresh.ts";
import { proxyBackendJsonGet } from "../../admin-panel/src/lib/bff/proxyBackendJson.ts";
import { handleAdminMeGet } from "../../admin-panel/src/lib/bff/adminSessionHandlers.ts";
import { handleCustomerDetailGet } from "../../admin-panel/src/lib/bff/customerHandlers.ts";
import { handleProvidersListGet } from "../../admin-panel/src/lib/bff/providerHandlers.ts";
import {
  ACCESS_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE,
} from "../../admin-panel/src/lib/auth/constants.ts";
import { hasAdminSessionCookie } from "../../admin-panel/src/lib/auth/routes.ts";
import { submitAdminLogout } from "../../admin-panel/src/auth/adminLogin.ts";
import {
  ADMIN_LOGOUT_UNCONFIRMED_WARNING,
  ADMIN_LOGOUT_WARNING_STORAGE_KEY,
  consumeAdminLogoutWarning,
  storeAdminLogoutWarning,
} from "../../admin-panel/src/lib/auth/logoutWarning.ts";

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function setCookieHeader(response: Response): string {
  if (typeof response.headers.getSetCookie === "function") {
    return response.headers.getSetCookie().join(", ");
  }
  return response.headers.get("set-cookie") ?? "";
}

describe("admin-panel refresh-token session flow", () => {
  beforeEach(() => {
    resetAdminRefreshStateForTests();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    resetAdminRefreshStateForTests();
  });

  it("refreshes with the backend refresh token and preserves admin access", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      jsonResponse(
        {
          success: true,
          data: {
            accessToken: "new-access",
            refreshToken: "new-refresh",
            expiresIn: 900,
          },
        },
        200,
      ),
    );

    const outcome = await refreshAdminSessionWithToken({
      refreshToken: "old-refresh",
      backendApiUrl: "http://backend.test",
      fetchImpl,
    });

    expect(outcome).toEqual({
      status: "refreshed",
      tokens: {
        accessToken: "new-access",
        refreshToken: "new-refresh",
        expiresIn: 900,
      },
    });
    expect(fetchImpl).toHaveBeenCalledWith(
      "http://backend.test/api/v1/auth/refresh",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ refreshToken: "old-refresh" }),
      }),
    );
  });

  it("classifies rejected tokens as invalid and 409/network/5xx as unavailable without retrying blindly", async () => {
    const invalidFetch = vi
      .fn()
      .mockResolvedValue(jsonResponse({ success: false }, 401));
    await expect(
      refreshAdminSessionWithToken({
        refreshToken: "revoked",
        backendApiUrl: "http://backend.test",
        fetchImpl: invalidFetch,
      }),
    ).resolves.toEqual({ status: "invalid" });
    expect(invalidFetch).toHaveBeenCalledTimes(1);

    const conflictFetch = vi.fn().mockResolvedValue(
      jsonResponse(
        {
          success: false,
          error: {
            code: "REFRESH_CONCURRENT",
            message: "Token refresh already in progress. Please retry.",
          },
        },
        409,
      ),
    );
    await expect(
      refreshAdminSessionWithToken({
        refreshToken: "token",
        backendApiUrl: "http://backend.test",
        fetchImpl: conflictFetch,
      }),
    ).resolves.toEqual({ status: "unavailable" });
    expect(conflictFetch).toHaveBeenCalledTimes(1);

    const unavailableFetch = vi
      .fn()
      .mockResolvedValue(jsonResponse({ success: false }, 503));
    await expect(
      refreshAdminSessionWithToken({
        refreshToken: "token",
        backendApiUrl: "http://backend.test",
        fetchImpl: unavailableFetch,
      }),
    ).resolves.toEqual({ status: "unavailable" });
    expect(unavailableFetch).toHaveBeenCalledTimes(1);

    const networkFetch = vi.fn().mockRejectedValue(new Error("network down"));
    await expect(
      refreshAdminSessionWithToken({
        refreshToken: "token",
        backendApiUrl: "http://backend.test",
        fetchImpl: networkFetch,
      }),
    ).resolves.toEqual({ status: "unavailable" });
    expect(networkFetch).toHaveBeenCalledTimes(1);
  });

  it("does not share rotated credentials across concurrent refresh callers or cache them locally", async () => {
    const previousBackendUrl = process.env.BACKEND_API_URL;
    process.env.BACKEND_API_URL = "http://backend.test";
    try {
      let resolveFirst!: (response: Response) => void;
      let resolveSecond!: (response: Response) => void;
      const fetchImpl = vi
        .fn()
        .mockImplementationOnce(
          () =>
            new Promise<Response>((resolve) => {
              resolveFirst = resolve;
            }),
        )
        .mockImplementationOnce(
          () =>
            new Promise<Response>((resolve) => {
              resolveSecond = resolve;
            }),
        );

      const first = refreshAdminSessionSingleFlight("same-token", fetchImpl);
      const second = refreshAdminSessionSingleFlight("same-token", fetchImpl);
      await Promise.resolve();
      // Every caller reaches the PostgreSQL-backed backend; no in-process or
      // Redis result cache exists to return another caller's credentials.
      expect(fetchImpl).toHaveBeenCalledTimes(2);
      resolveFirst(
        jsonResponse(
          {
            success: true,
            data: { accessToken: "a", refreshToken: "b", expiresIn: 900 },
          },
          200,
        ),
      );
      resolveSecond(
        jsonResponse(
          {
            success: false,
            error: {
              code: "REFRESH_CONCURRENT",
              message: "Token refresh already in progress. Please retry.",
            },
          },
          409,
        ),
      );
      const [a, b] = await Promise.all([first, second]);
      expect(a).toMatchObject({ status: "refreshed" });
      expect(b).toEqual({ status: "unavailable" });

      // A later caller presenting the old token hits the backend again rather
      // than reading a cached rotation result.
      const laterFetch = vi
        .fn()
        .mockResolvedValue(jsonResponse({ success: false }, 401));
      await expect(
        refreshAdminSessionSingleFlight("same-token", laterFetch),
      ).resolves.toEqual({ status: "invalid" });
      expect(laterFetch).toHaveBeenCalledTimes(1);
    } finally {
      if (previousBackendUrl === undefined) {
        delete process.env.BACKEND_API_URL;
      } else {
        process.env.BACKEND_API_URL = previousBackendUrl;
      }
    }
  });

  it("proxies with one refresh retry, sets rotated cookies, and preserves success", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(
          {
            success: false,
            error: { code: "TOKEN_EXPIRED", message: "Expired" },
          },
          401,
        ),
      )
      .mockResolvedValueOnce(
        jsonResponse({ success: true, data: { items: [1] } }, 200),
      );
    const refreshSession = vi.fn(async () => ({
      status: "refreshed" as const,
      tokens: {
        accessToken: "fresh-access",
        refreshToken: "fresh-refresh",
        expiresIn: 900,
      },
    }));

    const response = await proxyBackendJsonGet(
      "/api/v1/admin/customers",
      "Failed.",
      { fetch, parse: parseBackendJson, refreshSession },
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true, data: { items: [1] } });
    expect(refreshSession).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(fetch.mock.calls[1]?.[1]).toMatchObject({
      accessToken: "fresh-access",
    });
    const cookies = setCookieHeader(response);
    expect(cookies).toContain(`${ACCESS_TOKEN_COOKIE}=fresh-access`);
    expect(cookies).toContain(`${REFRESH_TOKEN_COOKIE}=fresh-refresh`);
  });

  it("does not loop when the retried request is still unauthorized", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(
          { success: false, error: { code: "TOKEN_EXPIRED", message: "Expired" } },
          401,
        ),
      )
      .mockResolvedValueOnce(
        jsonResponse(
          { success: false, error: { code: "UNAUTHORIZED", message: "Still invalid" } },
          401,
        ),
      );
    const refreshSession = vi.fn(async () => ({
      status: "refreshed" as const,
      tokens: {
        accessToken: "fresh-access",
        refreshToken: "fresh-refresh",
        expiresIn: 900,
      },
    }));

    const response = await proxyBackendJsonGet(
      "/api/v1/admin/customers",
      "Failed.",
      { fetch, parse: parseBackendJson, refreshSession },
    );

    expect(response.status).toBe(401);
    expect(refreshSession).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledTimes(2);
    const cookies = setCookieHeader(response);
    expect(cookies).toContain(`${ACCESS_TOKEN_COOKIE}=;`);
    expect(cookies).toContain(`${REFRESH_TOKEN_COOKIE}=;`);
    expect(cookies).not.toContain("fresh-access");
  });

  it("stale response after logout race cannot set rotated auth cookies", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(
          { success: false, error: { code: "TOKEN_EXPIRED", message: "Expired" } },
          401,
        ),
      )
      // The retried request uses the rotated access token, which the backend
      // rejects because logout revoked the session family in PostgreSQL.
      .mockResolvedValueOnce(
        jsonResponse(
          {
            success: false,
            error: { code: "INVALID_ACCESS_TOKEN", message: "Session revoked" },
          },
          401,
        ),
      );
    const refreshSession = vi.fn(async () => ({
      status: "refreshed" as const,
      tokens: {
        accessToken: "fresh-access",
        refreshToken: "fresh-refresh",
        expiresIn: 900,
      },
    }));

    const response = await proxyBackendJsonGet(
      "/api/v1/admin/customers",
      "Failed.",
      { fetch, parse: parseBackendJson, refreshSession },
    );

    expect(response.status).toBe(401);
    const cookies = setCookieHeader(response);
    expect(cookies).toContain(`${ACCESS_TOKEN_COOKIE}=;`);
    expect(cookies).toContain(`${REFRESH_TOKEN_COOKIE}=;`);
    expect(cookies).not.toContain("fresh-access");
    expect(cookies).not.toContain("fresh-refresh");
  });

  it("old refresh-token replay through the BFF clears cookies and returns no rotated credentials", async () => {
    const backendFetch = vi.fn().mockResolvedValue(
      jsonResponse(
        { success: false, error: { code: "TOKEN_EXPIRED", message: "Expired" } },
        401,
      ),
    );
    const refreshFetch = vi.fn().mockResolvedValue(
      jsonResponse(
        {
          success: false,
          error: {
            code: "INVALID_REFRESH_TOKEN",
            message: "Invalid or expired refresh token.",
          },
        },
        401,
      ),
    );

    const response = await proxyBackendJsonGet(
      "/api/v1/admin/customers",
      "Failed.",
      {
        fetch: backendFetch,
        parse: parseBackendJson,
        refreshSession: () =>
          refreshAdminSessionWithToken({
            refreshToken: "consumed-token",
            backendApiUrl: "http://backend.test",
            fetchImpl: refreshFetch,
          }),
      },
    );

    expect(response.status).toBe(401);
    expect(refreshFetch).toHaveBeenCalledTimes(1);
    expect(await response.json()).toEqual({
      success: false,
      error: "Expired",
    });
    const cookies = setCookieHeader(response);
    expect(cookies).toContain(`${ACCESS_TOKEN_COOKIE}=;`);
    expect(cookies).toContain(`${REFRESH_TOKEN_COOKIE}=;`);
  });

  it("clears both cookies on invalid refresh and returns 503 without clearing on unavailable refresh", async () => {
    const invalidFetch = vi.fn().mockResolvedValue(
      jsonResponse(
        { success: false, error: { code: "TOKEN_EXPIRED", message: "Expired" } },
        401,
      ),
    );
    const invalidResponse = await proxyBackendJsonGet(
      "/api/v1/admin/customers",
      "Failed.",
      {
        fetch: invalidFetch,
        parse: parseBackendJson,
        refreshSession: async () => ({ status: "invalid" }),
      },
    );
    expect(invalidResponse.status).toBe(401);
    expect(setCookieHeader(invalidResponse)).toContain(
      `${REFRESH_TOKEN_COOKIE}=;`,
    );

    const unavailableResponse = await proxyBackendJsonGet(
      "/api/v1/admin/customers",
      "Failed.",
      {
        fetch: vi.fn().mockResolvedValue(
          jsonResponse(
            {
              success: false,
              error: { code: "TOKEN_EXPIRED", message: "Expired" },
            },
            401,
          ),
        ),
        parse: parseBackendJson,
        refreshSession: async () => ({ status: "unavailable" }),
      },
    );
    expect(unavailableResponse.status).toBe(503);
    expect(setCookieHeader(unavailableResponse)).toBe("");
  });

  it("does not refresh on 403 permission failures", async () => {
    const fetch = vi.fn().mockResolvedValue(
      jsonResponse(
        { success: false, error: { code: "FORBIDDEN", message: "No access" } },
        403,
      ),
    );
    const refreshSession = vi.fn();
    const response = await proxyBackendJsonGet(
      "/api/v1/admin/customers",
      "Failed.",
      { fetch, parse: parseBackendJson, refreshSession },
    );
    expect(response.status).toBe(403);
    expect(refreshSession).not.toHaveBeenCalled();
  });

  it("auth/me extracts the admin user after refresh and rejects non-admin roles", async () => {
    const adminFetch = vi.fn().mockResolvedValue(
      jsonResponse(
        {
          success: true,
          data: {
            user: {
              id: "a1",
              email: "admin@example.com",
              name: "Admin",
              role: "ADMIN",
            },
          },
        },
        200,
      ),
    );
    const adminResponse = await handleAdminMeGet({
      fetch: adminFetch,
      parse: parseBackendJson,
    });
    expect(adminResponse.status).toBe(200);
    expect(await adminResponse.json()).toMatchObject({
      success: true,
      data: { id: "a1", role: "ADMIN" },
    });

    const nonAdminResponse = await handleAdminMeGet({
      fetch: vi.fn().mockResolvedValue(
        jsonResponse(
          {
            success: true,
            data: {
              user: { id: "c1", email: "c@example.com", name: "C", role: "CUSTOMER" },
            },
          },
          200,
        ),
      ),
      parse: parseBackendJson,
    });
    expect(nonAdminResponse.status).toBe(403);
    expect(setCookieHeader(nonAdminResponse)).toContain(
      `${ACCESS_TOKEN_COOKIE}=;`,
    );
  });

  it("customer and provider handlers use shared proxy session-clearing", async () => {
    const unauthorized = () =>
      jsonResponse(
        { success: false, error: { code: "UNAUTHORIZED", message: "Session expired" } },
        401,
      );
    const customerResponse = await handleCustomerDetailGet(
      "00000000-0000-4000-8000-000000000001",
      { fetch: vi.fn().mockResolvedValue(unauthorized()), parse: parseBackendJson },
    );
    expect(customerResponse.status).toBe(401);
    expect(setCookieHeader(customerResponse)).toContain(
      `${ACCESS_TOKEN_COOKIE}=;`,
    );

    const providersResponse = await handleProvidersListGet({
      fetch: vi.fn().mockResolvedValue(unauthorized()),
      parse: parseBackendJson,
    });
    expect(providersResponse.status).toBe(401);
    expect(setCookieHeader(providersResponse)).toContain(
      `${REFRESH_TOKEN_COOKIE}=;`,
    );
  });
});

describe("admin login/logout cookie lifecycle", () => {
  const originalBackendUrl = process.env.BACKEND_API_URL;

  beforeEach(() => {
    process.env.BACKEND_API_URL = "http://backend.test";
  });

  afterEach(() => {
    if (originalBackendUrl === undefined) {
      delete process.env.BACKEND_API_URL;
    } else {
      process.env.BACKEND_API_URL = originalBackendUrl;
    }
    vi.unstubAllGlobals();
  });

  it("login stores both access and refresh cookies", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse(
          {
            success: true,
            data: {
              accessToken: "access-1",
              refreshToken: "refresh-1",
              expiresIn: 900,
              user: { role: "ADMIN" },
            },
          },
          200,
        ),
      )
      .mockResolvedValueOnce(
        jsonResponse({ success: true, data: { user: { role: "ADMIN" } } }, 200),
      );
    vi.stubGlobal("fetch", fetchMock);
    const { POST } = await import(
      "../../admin-panel/src/app/api/auth/login/route.ts"
    );
    const response = await POST(
      new Request("http://localhost/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "admin@example.com",
          password: "StrongPassword123!",
        }),
      }),
    );

    expect(response.status).toBe(200);
    const cookies = setCookieHeader(response);
    expect(cookies).toContain(`${ACCESS_TOKEN_COOKIE}=access-1`);
    expect(cookies).toContain(`${REFRESH_TOKEN_COOKIE}=refresh-1`);
  });

  it("logout revokes refresh token server-side and clears both cookies", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse({ success: true }, 200));
    vi.stubGlobal("fetch", fetchMock);
    const { POST } = await import(
      "../../admin-panel/src/app/api/auth/logout/route.ts"
    );
    const response = await POST(
      new Request("http://localhost/api/auth/logout", {
        method: "POST",
        headers: { cookie: `${REFRESH_TOKEN_COOKIE}=refresh-1` },
      }),
    );

    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledWith(
      "http://backend.test/api/v1/auth/logout",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ refreshToken: "refresh-1" }),
      }),
    );
    const cookies = setCookieHeader(response);
    expect(cookies).toContain(`${ACCESS_TOKEN_COOKIE}=;`);
    expect(cookies).toContain(`${REFRESH_TOKEN_COOKIE}=;`);
  });

  it("session cookie detection accepts access or refresh cookie", () => {
    expect(hasAdminSessionCookie(`${ACCESS_TOKEN_COOKIE}=a`)).toBe(true);
    expect(hasAdminSessionCookie(`${REFRESH_TOKEN_COOKIE}=r`)).toBe(true);
    expect(hasAdminSessionCookie("other=r")).toBe(false);
  });

  it("logout connection failure clears cookies and reports SERVER_LOGOUT_UNCONFIRMED", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error("connection refused"));
    vi.stubGlobal("fetch", fetchMock);
    const { POST } = await import(
      "../../admin-panel/src/app/api/auth/logout/route.ts"
    );
    const response = await POST(
      new Request("http://localhost/api/auth/logout", {
        method: "POST",
        headers: { cookie: `${REFRESH_TOKEN_COOKIE}=refresh-1` },
      }),
    );

    expect(response.status).not.toBe(200);
    expect(await response.json()).toMatchObject({
      success: false,
      code: "SERVER_LOGOUT_UNCONFIRMED",
    });
    const cookies = setCookieHeader(response);
    expect(cookies).toContain(`${ACCESS_TOKEN_COOKIE}=;`);
    expect(cookies).toContain(`${REFRESH_TOKEN_COOKIE}=;`);
  });

  it("logout timeout aborts the backend call, clears cookies, and reports unconfirmed", async () => {
    vi.useFakeTimers();
    try {
      const fetchMock = vi.fn(
        (_url: string, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () => {
              reject(new DOMException("Aborted", "AbortError"));
            });
          }),
      );
      vi.stubGlobal("fetch", fetchMock);
      const { POST } = await import(
        "../../admin-panel/src/app/api/auth/logout/route.ts"
      );
      const pending = POST(
        new Request("http://localhost/api/auth/logout", {
          method: "POST",
          headers: { cookie: `${REFRESH_TOKEN_COOKIE}=refresh-1` },
        }),
      );
      await vi.advanceTimersByTimeAsync(10_000);
      const response = await pending;

      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(response.status).not.toBe(200);
      expect(await response.json()).toMatchObject({
        success: false,
        code: "SERVER_LOGOUT_UNCONFIRMED",
      });
      const cookies = setCookieHeader(response);
      expect(cookies).toContain(`${ACCESS_TOKEN_COOKIE}=;`);
      expect(cookies).toContain(`${REFRESH_TOKEN_COOKIE}=;`);
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([500, 503])(
    "logout backend HTTP %i clears cookies and reports SERVER_LOGOUT_UNCONFIRMED",
    async (status) => {
      const fetchMock = vi.fn().mockResolvedValue(
        jsonResponse({ success: false, error: { code: "INTERNAL_ERROR" } }, status),
      );
      vi.stubGlobal("fetch", fetchMock);
      const { POST } = await import(
        "../../admin-panel/src/app/api/auth/logout/route.ts"
      );
      const response = await POST(
        new Request("http://localhost/api/auth/logout", {
          method: "POST",
          headers: { cookie: `${REFRESH_TOKEN_COOKIE}=refresh-1` },
        }),
      );

      expect(response.status).not.toBe(200);
      expect(await response.json()).toMatchObject({
        success: false,
        code: "SERVER_LOGOUT_UNCONFIRMED",
      });
      const cookies = setCookieHeader(response);
      expect(cookies).toContain(`${ACCESS_TOKEN_COOKIE}=;`);
      expect(cookies).toContain(`${REFRESH_TOKEN_COOKIE}=;`);
    },
  );

  it("logout with malformed backend response clears cookies and reports unconfirmed", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response("not-json", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const { POST } = await import(
      "../../admin-panel/src/app/api/auth/logout/route.ts"
    );
    const response = await POST(
      new Request("http://localhost/api/auth/logout", {
        method: "POST",
        headers: { cookie: `${REFRESH_TOKEN_COOKIE}=refresh-1` },
      }),
    );

    expect(response.status).not.toBe(200);
    expect(await response.json()).toMatchObject({
      success: false,
      code: "SERVER_LOGOUT_UNCONFIRMED",
    });
    const cookies = setCookieHeader(response);
    expect(cookies).toContain(`${ACCESS_TOKEN_COOKIE}=;`);
    expect(cookies).toContain(`${REFRESH_TOKEN_COOKIE}=;`);
  });

  it("logout with missing backend configuration clears cookies and reports unconfirmed", async () => {
    const previousBackendUrl = process.env.BACKEND_API_URL;
    delete process.env.BACKEND_API_URL;
    try {
      const fetchMock = vi.fn();
      vi.stubGlobal("fetch", fetchMock);
      const { POST } = await import(
        "../../admin-panel/src/app/api/auth/logout/route.ts"
      );
      const response = await POST(
        new Request("http://localhost/api/auth/logout", {
          method: "POST",
          headers: { cookie: `${REFRESH_TOKEN_COOKIE}=refresh-1` },
        }),
      );

      expect(fetchMock).not.toHaveBeenCalled();
      expect(response.status).not.toBe(200);
      expect(await response.json()).toMatchObject({
        success: false,
        code: "SERVER_LOGOUT_UNCONFIRMED",
      });
      const cookies = setCookieHeader(response);
      expect(cookies).toContain(`${ACCESS_TOKEN_COOKIE}=;`);
      expect(cookies).toContain(`${REFRESH_TOKEN_COOKIE}=;`);
    } finally {
      if (previousBackendUrl === undefined) {
        delete process.env.BACKEND_API_URL;
      } else {
        process.env.BACKEND_API_URL = previousBackendUrl;
      }
    }
  });

  it("client logout helper surfaces unconfirmed server logout and stores the login warning", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse(
        {
          success: false,
          code: "SERVER_LOGOUT_UNCONFIRMED",
          error: ADMIN_LOGOUT_UNCONFIRMED_WARNING,
        },
        503,
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const result = await submitAdminLogout();
    expect(result).toEqual({
      success: false,
      code: "SERVER_LOGOUT_UNCONFIRMED",
      error: ADMIN_LOGOUT_UNCONFIRMED_WARNING,
    });

    const store = new Map<string, string>();
    vi.stubGlobal("window", {
      sessionStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => {
          store.set(key, value);
        },
        removeItem: (key: string) => {
          store.delete(key);
        },
      },
    });
    storeAdminLogoutWarning(result.success ? undefined : result.error);
    expect(store.get(ADMIN_LOGOUT_WARNING_STORAGE_KEY)).toBe(
      ADMIN_LOGOUT_UNCONFIRMED_WARNING,
    );
    expect(consumeAdminLogoutWarning()).toBe(ADMIN_LOGOUT_UNCONFIRMED_WARNING);
    expect(consumeAdminLogoutWarning()).toBeNull();
    expect(store.has(ADMIN_LOGOUT_WARNING_STORAGE_KEY)).toBe(false);
  });

  it("client logout helper returns success only for confirmed backend response", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse({ success: true }, 200)),
    );
    await expect(submitAdminLogout()).resolves.toEqual({ success: true });

    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new Error("network down")),
    );
    await expect(submitAdminLogout()).resolves.toMatchObject({
      success: false,
      code: "SERVER_LOGOUT_UNCONFIRMED",
    });
  });
});
