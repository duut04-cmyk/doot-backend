import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { ErrorCodes } from "../src/core/errors/error-codes.js";
import { createAuthenticateMiddleware } from "../src/core/middleware/authenticate.js";
import { errorHandlerMiddleware } from "../src/core/middleware/error-handler.js";
import { requestIdMiddleware } from "../src/core/middleware/request-id.js";
import { AuthController } from "../src/modules/auth/auth.controller.js";
import { hashRefreshToken } from "../src/modules/auth/auth.crypto.js";
import { AuthService } from "../src/modules/auth/auth.service.js";
import { InMemoryAuthRepository } from "./helpers/in-memory-auth-repository.js";

function createMailer() {
  return {
    sendVerificationEmail: vi.fn(async () => undefined),
    sendPasswordResetOtpEmail: vi.fn(async () => undefined),
    sendPickupOtpEmail: vi.fn(async () => undefined),
    sendDeliveryOtpEmail: vi.fn(async () => undefined),
  };
}

describe("PostgreSQL refresh coordination security", () => {
  let repository: InMemoryAuthRepository;
  let service: AuthService;

  beforeEach(() => {
    repository = new InMemoryAuthRepository();
    service = new AuthService(repository, createMailer());
  });

  async function createVerifiedAdmin(email = "admin@example.com") {
    const password = "StrongPassword123!";
    await service.signup({
      name: "Admin User",
      email,
      password,
    });
    const user = repository.users.find((item) => item.email === email);
    if (!user) throw new Error("Expected admin user");
    user.emailVerified = true;
    user.role = "ADMIN";
    return { email, password, user };
  }

  async function loginAdmin(email = "admin@example.com") {
    await createVerifiedAdmin(email);
    return service.loginAdmin({ email, password: "StrongPassword123!" });
  }

  function buildMeApp(authService = service, authRepository = repository) {
    const app = express();
    app.use(express.json());
    app.use(requestIdMiddleware);
    const controller = new AuthController(authService);
    const router = express.Router();
    router.get(
      "/me",
      createAuthenticateMiddleware(authRepository),
      controller.me,
    );
    app.use("/api/v1/auth", router);
    app.use(errorHandlerMiddleware);
    return app;
  }

  it("allows only one of two simultaneous refresh requests and never returns credentials to the loser", async () => {
    class BarrierAuthRepository extends InMemoryAuthRepository {
      private arrivals = 0;
      private openGate!: () => void;
      private readonly gate = new Promise<void>((resolve) => {
        this.openGate = resolve;
      });

      override async findRefreshTokenByHash(tokenHash: string) {
        const row = await super.findRefreshTokenByHash(tokenHash);
        if (row && row.revokedAt === null) {
          this.arrivals += 1;
          if (this.arrivals >= 2) {
            this.openGate();
          }
          await this.gate;
        }
        return row;
      }
    }

    repository = new BarrierAuthRepository();
    service = new AuthService(repository, createMailer());
    const login = await loginAdmin();
    const oldToken = login.data.refreshToken;

    const results = await Promise.allSettled([
      service.refreshSession({ refreshToken: oldToken }),
      service.refreshSession({ refreshToken: oldToken }),
    ]);
    const fulfilled = results.filter(
      (result): result is PromiseFulfilledResult<
        Awaited<ReturnType<AuthService["refreshSession"]>>
      > => result.status === "fulfilled",
    );
    const rejected = results.filter(
      (result): result is PromiseRejectedResult => result.status === "rejected",
    );

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0]!.reason).toMatchObject({
      statusCode: 409,
      code: ErrorCodes.REFRESH_CONCURRENT,
    });
    expect(rejected[0]!.reason).not.toHaveProperty("data");

    const activeTokens = repository.refreshTokens.filter(
      (token) => token.revokedAt === null,
    );
    expect(activeTokens).toHaveLength(1);
    expect(activeTokens[0]!.tokenHash).toBe(
      hashRefreshToken(fulfilled[0]!.value.data.refreshToken),
    );
    expect(repository.refreshSessions[0]!.revokedAt).toBeNull();
    expect(repository.refreshRotations).toHaveLength(1);
    expect(repository.refreshRotations[0]!.tokenHash).toBe(
      hashRefreshToken(oldToken),
    );
  });

  it("coordinates refresh across two separate application instances sharing PostgreSQL", async () => {
    class BarrierAuthRepository extends InMemoryAuthRepository {
      private arrivals = 0;
      private openGate!: () => void;
      private readonly gate = new Promise<void>((resolve) => {
        this.openGate = resolve;
      });

      override async findRefreshTokenByHash(tokenHash: string) {
        const row = await super.findRefreshTokenByHash(tokenHash);
        if (row && row.revokedAt === null) {
          this.arrivals += 1;
          if (this.arrivals >= 2) this.openGate();
          await this.gate;
        }
        return row;
      }
    }

    repository = new BarrierAuthRepository();
    const instanceA = new AuthService(repository, createMailer());
    const instanceB = new AuthService(repository, createMailer());
    service = instanceA;
    await createVerifiedAdmin();
    const login = await instanceA.loginAdmin({
      email: "admin@example.com",
      password: "StrongPassword123!",
    });

    const results = await Promise.allSettled([
      instanceA.refreshSession({ refreshToken: login.data.refreshToken }),
      instanceB.refreshSession({ refreshToken: login.data.refreshToken }),
    ]);
    const fulfilled = results.filter(
      (result): result is PromiseFulfilledResult<
        Awaited<ReturnType<AuthService["refreshSession"]>>
      > => result.status === "fulfilled",
    );
    const rejected = results.filter(
      (result): result is PromiseRejectedResult => result.status === "rejected",
    );

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0]!.reason).toMatchObject({
      statusCode: 409,
      code: ErrorCodes.REFRESH_CONCURRENT,
    });
    expect(rejected[0]!.reason).not.toHaveProperty("data");
    expect(
      repository.refreshTokens.filter((token) => token.revokedAt === null),
    ).toHaveLength(1);
    expect(repository.refreshSessions[0]!.revokedAt).toBeNull();
  });

  it("delayed request reading the old token after commit returns 409 with no replacement credentials", async () => {
    const login = await loginAdmin();
    const oldToken = login.data.refreshToken;
    const winning = await service.refreshSession({ refreshToken: oldToken });
    const delayedInstance = new AuthService(repository, createMailer());

    const error = await delayedInstance
      .refreshSession({ refreshToken: oldToken })
      .catch((caught: unknown) => caught);
    expect(error).toMatchObject({
      statusCode: 409,
      code: ErrorCodes.REFRESH_CONCURRENT,
    });
    expect(error).not.toHaveProperty("data");
    expect(JSON.stringify(error)).not.toContain(winning.data.accessToken);
    expect(JSON.stringify(error)).not.toContain(winning.data.refreshToken);
    expect(
      repository.refreshTokens.filter((token) => token.revokedAt === null),
    ).toHaveLength(1);
    expect(repository.refreshSessions[0]!.revokedAt).toBeNull();
  });

  it("committed rotation whose response is lost keeps the replacement session alive during marker validity", async () => {
    const login = await loginAdmin();
    const oldToken = login.data.refreshToken;
    const winning = await service.refreshSession({ refreshToken: oldToken });
    const restartedInstance = new AuthService(repository, createMailer());

    // Pretend the winning HTTP response never reached the browser.
    await expect(
      restartedInstance.refreshSession({ refreshToken: oldToken }),
    ).rejects.toMatchObject({
      statusCode: 409,
      code: ErrorCodes.REFRESH_CONCURRENT,
    });
    expect(repository.refreshSessions[0]!.revokedAt).toBeNull();
    expect(repository.refreshRotations).toHaveLength(1);
    const continued = await restartedInstance.refreshSession({
      refreshToken: winning.data.refreshToken,
    });
    expect(continued.data.refreshToken).toBeTruthy();
  });

  it("returns 409 without credentials or family revocation for a recent consumed-token retry", async () => {
    const login = await loginAdmin();
    const oldToken = login.data.refreshToken;
    const refreshed = await service.refreshSession({ refreshToken: oldToken });
    const newToken = refreshed.data.refreshToken;

    await expect(
      service.refreshSession({ refreshToken: oldToken }),
    ).rejects.toMatchObject({
      statusCode: 409,
      code: ErrorCodes.REFRESH_CONCURRENT,
    });

    expect(repository.refreshTokens.filter((token) => token.revokedAt === null)).toHaveLength(
      1,
    );
    expect(repository.refreshTokens.every((token) => token.revokedAt !== null)).toBe(
      false,
    );
    expect(repository.refreshSessions.every((session) => session.revokedAt !== null)).toBe(
      false,
    );
    expect(repository.refreshRotations).toHaveLength(1);

    // The winning session survives and its replacement token remains usable.
    const me = await request(buildMeApp())
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${refreshed.data.accessToken}`);
    expect(me.status).toBe(200);
    const rotatedAgain = await service.refreshSession({ refreshToken: newToken });
    expect(rotatedAgain.data.refreshToken).toBeTruthy();
  });

  it("detects genuine reuse and revokes the whole family after the rotation marker expires", async () => {
    const login = await loginAdmin();
    const oldToken = login.data.refreshToken;
    const refreshed = await service.refreshSession({ refreshToken: oldToken });
    const newToken = refreshed.data.refreshToken;

    for (const rotation of repository.refreshRotations) {
      rotation.expiresAt = new Date(Date.now() - 1000);
    }

    await expect(
      service.refreshSession({ refreshToken: oldToken }),
    ).rejects.toMatchObject({
      statusCode: 401,
      code: ErrorCodes.INVALID_REFRESH_TOKEN,
    });

    expect(repository.refreshTokens.every((token) => token.revokedAt !== null)).toBe(
      true,
    );
    expect(repository.refreshSessions.every((session) => session.revokedAt !== null)).toBe(
      true,
    );
    expect(repository.refreshRotations).toHaveLength(0);

    await expect(
      service.refreshSession({ refreshToken: newToken }),
    ).rejects.toMatchObject({
      statusCode: 401,
      code: ErrorCodes.INVALID_REFRESH_TOKEN,
    });

    const me = await request(buildMeApp())
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${refreshed.data.accessToken}`);
    expect(me.status).toBe(401);
  });

  it("revokes the complete family on logout even when logout uses an older token", async () => {
    const login = await loginAdmin();
    const oldToken = login.data.refreshToken;
    const refreshed = await service.refreshSession({ refreshToken: oldToken });
    const newToken = refreshed.data.refreshToken;

    await service.logout({ refreshToken: oldToken });

    expect(repository.refreshTokens.every((token) => token.revokedAt !== null)).toBe(
      true,
    );
    expect(repository.refreshSessions.every((session) => session.revokedAt !== null)).toBe(
      true,
    );
    expect(repository.refreshRotations).toHaveLength(0);

    await expect(
      service.refreshSession({ refreshToken: oldToken }),
    ).rejects.toMatchObject({
      statusCode: 401,
      code: ErrorCodes.INVALID_REFRESH_TOKEN,
    });
    await expect(
      service.refreshSession({ refreshToken: newToken }),
    ).rejects.toMatchObject({
      statusCode: 401,
      code: ErrorCodes.INVALID_REFRESH_TOKEN,
    });
    const me = await request(buildMeApp())
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${refreshed.data.accessToken}`);
    expect(me.status).toBe(401);
  });

  it("logout racing with refresh: logout wins before rotation and no session is restored", async () => {
    class LogoutFirstRepository extends InMemoryAuthRepository {
      private firstLock = true;
      private lockEntered!: () => void;
      private readonly lockEnteredPromise = new Promise<void>((resolve) => {
        this.lockEntered = resolve;
      });
      private releaseRefresh!: () => void;
      private readonly logoutCompleted = new Promise<void>((resolve) => {
        this.releaseRefresh = resolve;
      });

      override async lockRefreshSessionForUpdate(
        id: string,
      ): Promise<import("@prisma/client").RefreshSession | null> {
        if (this.firstLock) {
          this.firstLock = false;
          this.lockEntered();
          await this.logoutCompleted;
        }
        return super.lockRefreshSessionForUpdate(id);
      }

      waitForRefreshLock(): Promise<void> {
        return this.lockEnteredPromise;
      }

      allowRefreshToContinue(): void {
        this.releaseRefresh();
      }
    }

    const racingRepository = new LogoutFirstRepository();
    const racingService = new AuthService(racingRepository, createMailer());
    service = racingService;
    repository = racingRepository;
    const login = await loginAdmin();

    const refreshPromise = racingService.refreshSession({
      refreshToken: login.data.refreshToken,
    });
    await racingRepository.waitForRefreshLock();
    await racingService.logout({ refreshToken: login.data.refreshToken });
    racingRepository.allowRefreshToContinue();

    await expect(refreshPromise).rejects.toMatchObject({
      statusCode: 401,
      code: ErrorCodes.INVALID_REFRESH_TOKEN,
    });
    expect(racingRepository.refreshTokens).toHaveLength(1);
    expect(racingRepository.refreshTokens[0]!.revokedAt).not.toBeNull();
    expect(racingRepository.refreshSessions[0]!.revokedAt).not.toBeNull();
    expect(racingRepository.refreshRotations).toHaveLength(0);
  });

  it("logout racing with refresh: refresh commits first, then logout revokes the new token and session", async () => {
    class PauseAfterRotationRepository extends InMemoryAuthRepository {
      private pauseNext = true;
      private rotationCreated!: () => void;
      private readonly rotationCreatedPromise = new Promise<void>((resolve) => {
        this.rotationCreated = resolve;
      });
      private releaseRotation!: () => void;
      private readonly releaseRotationPromise = new Promise<void>((resolve) => {
        this.releaseRotation = resolve;
      });

      override async createRefreshRotation(data: {
        tokenHash: string;
        familyId: string;
        expiresAt: Date;
      }) {
        const rotation = await super.createRefreshRotation(data);
        if (this.pauseNext) {
          this.pauseNext = false;
          this.rotationCreated();
          await this.releaseRotationPromise;
        }
        return rotation;
      }

      waitForRotation(): Promise<void> {
        return this.rotationCreatedPromise;
      }

      allowCommit(): void {
        this.releaseRotation();
      }
    }

    const racingRepository = new PauseAfterRotationRepository();
    const racingService = new AuthService(racingRepository, createMailer());
    service = racingService;
    repository = racingRepository;
    const login = await loginAdmin();
    const oldToken = login.data.refreshToken;

    const refreshPromise = racingService.refreshSession({ refreshToken: oldToken });
    await racingRepository.waitForRotation();
    const logoutPromise = racingService.logout({ refreshToken: oldToken });
    await Promise.resolve();
    racingRepository.allowCommit();

    const refreshed = await refreshPromise;
    await logoutPromise;

    expect(refreshed.data.refreshToken).toBeTruthy();
    expect(racingRepository.refreshTokens).toHaveLength(2);
    expect(racingRepository.refreshTokens.every((token) => token.revokedAt !== null)).toBe(
      true,
    );
    expect(racingRepository.refreshSessions[0]!.revokedAt).not.toBeNull();
    expect(racingRepository.refreshRotations).toHaveLength(0);
    await expect(
      racingService.refreshSession({ refreshToken: refreshed.data.refreshToken }),
    ).rejects.toMatchObject({ statusCode: 401 });
    const me = await request(buildMeApp(racingService, racingRepository))
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${refreshed.data.accessToken}`);
    expect(me.status).toBe(401);
  });

  it("rolls back the rotation transaction on database write failure and permits a safe retry", async () => {
    class FailOnceRotationRepository extends InMemoryAuthRepository {
      failNext = true;
      override async createRefreshRotation(data: {
        tokenHash: string;
        familyId: string;
        expiresAt: Date;
      }) {
        if (this.failNext) {
          this.failNext = false;
          throw new Error("simulated transaction failure");
        }
        return super.createRefreshRotation(data);
      }
    }

    const failingRepository = new FailOnceRotationRepository();
    const failingService = new AuthService(failingRepository, createMailer());
    service = failingService;
    repository = failingRepository;
    const login = await loginAdmin();
    const oldToken = login.data.refreshToken;

    await expect(
      failingService.refreshSession({ refreshToken: oldToken }),
    ).rejects.toThrow("simulated transaction failure");

    // Nothing committed: old token remains active, no new token or marker exists.
    expect(failingRepository.refreshTokens).toHaveLength(1);
    expect(failingRepository.refreshTokens[0]!.revokedAt).toBeNull();
    expect(failingRepository.refreshSessions[0]!.revokedAt).toBeNull();
    expect(failingRepository.refreshRotations).toHaveLength(0);

    const retry = await failingService.refreshSession({ refreshToken: oldToken });
    expect(retry.data.refreshToken).toBeTruthy();
    expect(
      failingRepository.refreshTokens.filter((token) => token.revokedAt === null),
    ).toHaveLength(1);
  });

  it("fails safely on a database connection timeout and returns HTTP 503", async () => {
    class ConnectionTimeoutRepository extends InMemoryAuthRepository {
      override async findRefreshTokenByHash(): Promise<null> {
        throw Object.assign(
          new Error("Timed out fetching a new connection from the connection pool."),
          { code: "P2024" },
        );
      }
    }

    const timeoutRepository = new ConnectionTimeoutRepository();
    const timeoutService = new AuthService(timeoutRepository, createMailer());
    service = timeoutService;
    repository = timeoutRepository;
    await createVerifiedAdmin();

    const app = createApp({
      authController: new AuthController(timeoutService),
    });
    const response = await request(app)
      .post("/api/v1/auth/refresh")
      .send({ refreshToken: "some-refresh-token" });

    expect(response.status).toBe(503);
    expect(response.body.success).toBe(false);
    expect(response.body.error.code).toBe(ErrorCodes.SERVICE_UNAVAILABLE);
  });

  it("survives a process restart: committed rotation is visible to a new instance and an uncommitted failure rolls back", async () => {
    const login = await loginAdmin();
    const oldToken = login.data.refreshToken;

    // Instance A commits a rotation.
    const instanceA = service;
    const rotated = await instanceA.refreshSession({ refreshToken: oldToken });

    // Instance B starts fresh against the shared repository state. The recent
    // rotation marker prevents a legitimate retry from destroying the winning
    // session, while returning no credentials for the consumed token.
    const instanceB = new AuthService(repository, createMailer());
    await expect(
      instanceB.refreshSession({ refreshToken: oldToken }),
    ).rejects.toMatchObject({
      statusCode: 409,
      code: ErrorCodes.REFRESH_CONCURRENT,
    });
    expect(repository.refreshSessions[0]!.revokedAt).toBeNull();
    expect(repository.refreshRotations).toHaveLength(1);
    const meBefore = await request(buildMeApp(service, repository))
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${rotated.data.accessToken}`);
    expect(meBefore.status).toBe(200);
    const rotatedAgain = await instanceB.refreshSession({
      refreshToken: rotated.data.refreshToken,
    });
    expect(rotatedAgain.data.refreshToken).toBeTruthy();

    // After the marker expires, replaying the old token is genuine reuse.
    for (const rotation of repository.refreshRotations) {
      rotation.expiresAt = new Date(Date.now() - 1000);
    }
    await expect(
      instanceB.refreshSession({ refreshToken: oldToken }),
    ).rejects.toMatchObject({
      statusCode: 401,
      code: ErrorCodes.INVALID_REFRESH_TOKEN,
    });
    expect(repository.refreshSessions[0]!.revokedAt).not.toBeNull();
    expect(repository.refreshRotations).toHaveLength(0);
    await expect(
      new AuthService(repository, createMailer()).refreshSession({
        refreshToken: rotatedAgain.data.refreshToken,
      }),
    ).rejects.toMatchObject({ statusCode: 401 });

    // A fresh login whose rotation transaction failed before commit remains
    // usable by a new instance because the rollback left the old token active.
    class FailOnceRepo extends InMemoryAuthRepository {
      fail = true;
      override async createRefreshRotation(data: {
        tokenHash: string;
        familyId: string;
        expiresAt: Date;
      }) {
        if (this.fail) {
          this.fail = false;
          throw new Error("process crashed before commit");
        }
        return super.createRefreshRotation(data);
      }
    }
    const restartedRepo = new FailOnceRepo();
    const restartedService = new AuthService(restartedRepo, createMailer());
    service = restartedService;
    repository = restartedRepo;
    const secondLogin = await loginAdmin("restart@example.com");
    await expect(
      restartedService.refreshSession({
        refreshToken: secondLogin.data.refreshToken,
      }),
    ).rejects.toThrow("process crashed before commit");
    const nextInstance = new AuthService(restartedRepo, createMailer());
    const refreshed = await nextInstance.refreshSession({
      refreshToken: secondLogin.data.refreshToken,
    });
    expect(refreshed.data.refreshToken).toBeTruthy();
  });

  it("cleans up expired coordination records and revokes every session on password reset", async () => {
    const login = await loginAdmin();
    const oldToken = login.data.refreshToken;
    const refreshed = await service.refreshSession({ refreshToken: oldToken });
    expect(repository.refreshRotations).toHaveLength(1);
    repository.refreshRotations[0]!.expiresAt = new Date(Date.now() - 1000);

    await service.refreshSession({ refreshToken: refreshed.data.refreshToken });
    expect(repository.refreshRotations).toHaveLength(1);
    expect(repository.refreshRotations[0]!.tokenHash).toBe(
      hashRefreshToken(refreshed.data.refreshToken),
    );

    // Password reset revokes all sessions and makes session-bound access tokens
    // fail even before their JWT expiry.
    const resetRepo = new InMemoryAuthRepository();
    let lastOtp: string | undefined;
    const captureMailer = createMailer();
    captureMailer.sendPasswordResetOtpEmail.mockImplementation(
      async (input: { otp: string }) => {
        lastOtp = input.otp;
      },
    );
    const resetService = new AuthService(resetRepo, captureMailer);
    await resetService.signup({
      name: "Reset Admin",
      email: "reset-admin@example.com",
      password: "StrongPassword123!",
    });
    const resetUser = resetRepo.users.find(
      (item) => item.email === "reset-admin@example.com",
    )!;
    resetUser.emailVerified = true;
    resetUser.role = "ADMIN";
    const resetLogin = await resetService.loginAdmin({
      email: "reset-admin@example.com",
      password: "StrongPassword123!",
    });

    await resetService.forgotPassword({ email: "reset-admin@example.com" });
    expect(lastOtp).toBeTruthy();
    const verified = await resetService.verifyPasswordResetOtp({
      email: "reset-admin@example.com",
      otp: lastOtp!,
    });
    await resetService.resetPassword({
      resetToken: verified.data.resetToken,
      newPassword: "NewStrongPassword123!",
    });
    expect(
      resetRepo.refreshSessions.every((session) => session.revokedAt !== null),
    ).toBe(true);
    expect(
      resetRepo.refreshTokens.every((token) => token.revokedAt !== null),
    ).toBe(true);
    const me = await request(buildMeApp(resetService, resetRepo))
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${resetLogin.data.accessToken}`);
    expect(me.status).toBe(401);
  });
});
