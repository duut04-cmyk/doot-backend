import { spawn } from "node:child_process";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const backendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        server.close();
        reject(new Error("Could not allocate a local test port."));
        return;
      }
      const { port } = address;
      server.close((error) => (error ? reject(error) : resolve(port)));
    });
  });
}

function cleanChildEnv(port: number): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    NODE_ENV: "development",
    PORT: String(port),
    DATABASE_URL: "",
    DIRECT_URL: "",
    RESEND_API_KEY: "",
    EMAIL_FROM: "",
    RESEND_FROM_EMAIL: "",
    WAITLIST_LAUNCH_ENABLED: "false",
    REFUND_RECONCILIATION_ENABLED: "false",
    SMS_PROVIDER: "mock",
    MSG91_ENABLED: "false",
    JWT_ACCESS_SECRET: "phase21g-isolated-server-lifecycle-secret-key",
  };
  delete env.TEST_DATABASE_URL;
  delete env.WAITLIST_CONTRACT_TEST_DATABASE_URL;
  delete env.WAITLIST_CONTRACT_TEST_DATA_DIR;
  delete env.WAITLIST_CONTRACT_TEST_WORK_DIR;
  return env;
}

describe("Phase 21G isolated Backend worker lifecycle", () => {
  it.each(["SIGTERM", "SIGINT"] as const)(
    "starts without confirmation worker activation or rollout config and shuts down gracefully on %s",
    async (signal) => {
      const port = await freePort();
      const child = spawn(process.execPath, ["--import", "tsx", "src/server.ts"], {
        cwd: backendDir,
        env: cleanChildEnv(port),
        stdio: ["ignore", "pipe", "pipe"],
      });
      let output = "";
      child.stdout.on("data", (chunk) => {
        output += chunk.toString();
      });
      child.stderr.on("data", (chunk) => {
        output += chunk.toString();
      });
      const exitPromise = new Promise<{
        code: number | null;
        signal: NodeJS.Signals | null;
      }>((resolve) => {
        child.once("exit", (code, exitSignal) => resolve({ code, signal: exitSignal }));
      });

      try {
        await waitForOutput(() => output.includes("Dutt backend listening"), 30_000);
        expect(output).not.toContain("waitlist_campaign_worker_started");
        expect(output).not.toContain("waitlist_campaign_worker_not_started");
        expect(output).not.toContain("waitlist_confirmation_email_worker_started");

        expect(child.kill(signal)).toBe(true);
        const exited = await waitForExit(exitPromise, 10_000);
        expect(exited).toEqual({ code: 0, signal: null });
        expect(output).toContain("Shutting down gracefully");
        expect(output).toContain("Shutdown complete");
      } finally {
        if (child.exitCode === null && child.signalCode === null) {
          child.kill("SIGKILL");
          await exitPromise;
        }
      }
    },
    60_000,
  );
});

async function waitForOutput(
  predicate: () => boolean,
  timeoutMs: number,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error("Timed out waiting for isolated Backend startup output.");
}

async function waitForExit(
  exitPromise: Promise<{ code: number | null; signal: NodeJS.Signals | null }>,
  timeoutMs: number,
) {
  return Promise.race([
    exitPromise,
    new Promise<never>((_resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error("Timed out waiting for isolated Backend exit.")),
        timeoutMs,
      );
      timer.unref?.();
    }),
  ]);
}
