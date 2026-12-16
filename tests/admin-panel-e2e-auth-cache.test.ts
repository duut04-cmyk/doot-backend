import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  authStateHasFreshAccessToken,
  decodeJwtExpiryMs,
  readAuthStorageState,
  withAuthCacheLock,
  writeAuthStorageStateAtomic,
} from "../../admin-panel/e2e/auth-cache.ts";

function makeJwt(expSeconds: number): string {
  const header = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString(
    "base64url",
  );
  const payload = Buffer.from(
    JSON.stringify({ sub: "admin-1", exp: expSeconds }),
  ).toString("base64url");
  return `${header}.${payload}.sig`;
}

const tempDirs: string[] = [];
function tempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "doot-e2e-auth-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("admin-panel E2E auth cache", () => {
  it("requires fresh access-token expiry and rejects expired or malformed caches", () => {
    const dir = tempDir();
    const file = path.join(dir, "admin.json");
    const nowMs = Date.UTC(2026, 2, 15, 12, 0, 0);
    const futureExp = Math.floor((nowMs + 10 * 60_000) / 1000);

    writeAuthStorageStateAtomic(file, {
      cookies: [
        {
          name: "doot_admin_access_token",
          value: makeJwt(futureExp),
          expires: futureExp,
        },
      ],
      origins: [],
    });
    expect(
      authStateHasFreshAccessToken({
        filePath: file,
        nowMs,
        minRemainingMs: 5 * 60_000,
      }),
    ).toBe(true);
    expect(
      authStateHasFreshAccessToken({
        filePath: file,
        nowMs: nowMs + 8 * 60_000,
        minRemainingMs: 5 * 60_000,
      }),
    ).toBe(false);
    expect(decodeJwtExpiryMs("not-a-jwt")).toBeNull();

    fs.writeFileSync(file, "{not-json");
    expect(readAuthStorageState(file)).toBeNull();
    expect(
      authStateHasFreshAccessToken({ filePath: file, nowMs }),
    ).toBe(false);
  });

  it("writes atomically and leaves no temp files behind", () => {
    const dir = tempDir();
    const file = path.join(dir, ".auth", "admin.json");
    writeAuthStorageStateAtomic(file, { cookies: [], origins: [] });
    writeAuthStorageStateAtomic(file, {
      cookies: [{ name: "x", value: "y" }],
      origins: [],
    });

    expect(readAuthStorageState(file)?.cookies).toEqual([
      { name: "x", value: "y" },
    ]);
    expect(fs.readdirSync(path.dirname(file))).toEqual(["admin.json"]);
  });

  it("serializes concurrent auth cache updates and always releases the lock", async () => {
    const dir = tempDir();
    const lock = path.join(dir, "admin.json.lock");
    const events: string[] = [];
    let releaseFirst!: () => void;
    const firstGate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });

    const first = withAuthCacheLock(lock, async () => {
      events.push("first-start");
      await firstGate;
      events.push("first-end");
    });
    await new Promise((resolve) => setTimeout(resolve, 20));
    const second = withAuthCacheLock(lock, async () => {
      events.push("second-start");
    });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(events).toEqual(["first-start"]);
    expect(fs.existsSync(lock)).toBe(true);

    releaseFirst();
    await Promise.all([first, second]);
    expect(events).toEqual(["first-start", "first-end", "second-start"]);
    expect(fs.existsSync(lock)).toBe(false);

    await expect(
      withAuthCacheLock(lock, async () => {
        throw new Error("login failed");
      }),
    ).rejects.toThrow("login failed");
    expect(fs.existsSync(lock)).toBe(false);
  });

  it("recovers a stale lock left by a crashed setup process", async () => {
    const dir = tempDir();
    const lock = path.join(dir, "admin.json.lock");
    fs.writeFileSync(lock, "stale");
    const old = new Date(Date.now() - 10 * 60_000);
    fs.utimesSync(lock, old, old);

    const result = await withAuthCacheLock(
      lock,
      async () => "recovered",
      { staleMs: 1000, timeoutMs: 1000 },
    );
    expect(result).toBe("recovered");
    expect(fs.existsSync(lock)).toBe(false);
  });
});
