/**
 * PostgreSQL integration tests for admin refresh coordination.
 * Requires TEST_DATABASE_URL pointing at the disposable local test database.
 */
import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { tryPostgresConcurrencyTestDatabaseUrl } from "./helpers/postgres-concurrency-test-database.js";

const rawTestDatabaseUrl = process.env.TEST_DATABASE_URL;
const validatedTestDatabaseUrl =
  tryPostgresConcurrencyTestDatabaseUrl(rawTestDatabaseUrl);
if (validatedTestDatabaseUrl) {
  process.env.DATABASE_URL = validatedTestDatabaseUrl;
  process.env.DIRECT_URL = validatedTestDatabaseUrl;
  process.env.NODE_ENV = "test";
}

const describePg = validatedTestDatabaseUrl ? describe : describe.skip;

describePg("Admin refresh coordination (PostgreSQL integration)", () => {
  const TEST_DATABASE_URL = validatedTestDatabaseUrl!;
  let prisma: PrismaClient;
  let AuthServiceClass: typeof import("../src/modules/auth/auth.service.js").AuthService;
  let PrismaAuthRepository: typeof import("../src/modules/auth/auth.repository.js").AuthRepository;
  let disconnectDatabase: typeof import("../src/config/database.js").disconnectDatabase;
  let refreshSessionSchema: typeof import("../src/modules/auth/auth.schema.js").refreshSessionSchema;
  let ErrorCodes: typeof import("../src/core/errors/error-codes.js").ErrorCodes;
  let service: InstanceType<typeof AuthServiceClass>;
  let mailer: ReturnType<typeof createMailer>;

  function createMailer() {
    return {
      sendVerificationEmail: vi.fn(async () => undefined),
      sendPasswordResetOtpEmail: vi.fn(async () => undefined),
      sendPickupOtpEmail: vi.fn(async () => undefined),
      sendDeliveryOtpEmail: vi.fn(async () => undefined),
    };
  }

  beforeAll(async () => {
    const dbMod = await import("../src/config/database.js");
    disconnectDatabase = dbMod.disconnectDatabase;
    await disconnectDatabase();

    prisma = new PrismaClient({
      datasources: { db: { url: TEST_DATABASE_URL } },
    });
    await prisma.$connect();

    const authServiceMod = await import(
      "../src/modules/auth/auth.service.js"
    );
    const authRepoMod = await import("../src/modules/auth/auth.repository.js");
    const schemaMod = await import("../src/modules/auth/auth.schema.js");
    const errorCodesMod = await import("../src/core/errors/error-codes.js");
    AuthServiceClass = authServiceMod.AuthService;
    PrismaAuthRepository = authRepoMod.AuthRepository;
    refreshSessionSchema = schemaMod.refreshSessionSchema;
    ErrorCodes = errorCodesMod.ErrorCodes;
    mailer = createMailer();
    service = new AuthServiceClass(new PrismaAuthRepository(), mailer);
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.$disconnect();
    }
    await disconnectDatabase?.();
  });

  beforeEach(async () => {
    await prisma.refreshRotation.deleteMany();
    await prisma.refreshToken.deleteMany();
    await prisma.refreshSession.deleteMany();
    await prisma.user.deleteMany();
    mailer = createMailer();
    service = new AuthServiceClass(new PrismaAuthRepository(), mailer);
  });

  async function createAdminAndLogin(
    authService: InstanceType<typeof AuthServiceClass>,
    email = `admin-${Date.now()}-${Math.random().toString(16).slice(2)}@example.com`,
  ) {
    await authService.signup({
      name: "Admin User",
      email,
      password: "StrongPassword123!",
    });
    await prisma.user.update({
      where: { email },
      data: { emailVerified: true, role: "ADMIN" },
    });
    return authService.loginAdmin({
      email,
      password: "StrongPassword123!",
    });
  }

  it("serializes two simultaneous refresh requests with one rotation and no loser credentials", async () => {
    const { AuthService: Service } = await import(
      "../src/modules/auth/auth.service.js"
    );
    class BarrierRepository extends PrismaAuthRepository {
      private arrivals = 0;
      private openGate!: () => void;
      private readonly gate = new Promise<void>((resolve) => {
        this.openGate = resolve;
      });

      override async findRefreshTokenByHash(
        tokenHash: string,
        client?: Parameters<PrismaAuthRepository["findRefreshTokenByHash"]>[1],
      ) {
        const row = await super.findRefreshTokenByHash(tokenHash, client);
        if (row && row.revokedAt === null) {
          this.arrivals += 1;
          if (this.arrivals >= 2) this.openGate();
          await this.gate;
        }
        return row;
      }
    }

    const repo = new BarrierRepository();
    const instanceA = new Service(repo, mailer);
    const instanceB = new Service(repo, mailer);
    const login = await createAdminAndLogin(instanceA);

    const results = await Promise.allSettled([
      instanceA.refreshSession({ refreshToken: login.data.refreshToken }),
      instanceB.refreshSession({ refreshToken: login.data.refreshToken }),
    ]);
    const fulfilled = results.filter(
      (result): result is PromiseFulfilledResult<
        Awaited<ReturnType<InstanceType<typeof Service>["refreshSession"]>>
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
    expect(await prisma.refreshToken.count()).toBe(2);
    expect(
      await prisma.refreshToken.count({ where: { revokedAt: null } }),
    ).toBe(1);
    expect(await prisma.refreshRotation.count()).toBe(1);
    expect(await prisma.refreshSession.count({ where: { revokedAt: null } })).toBe(
      1,
    );
  });

  it("delayed second request reading old token after winner commit gets 409 without revoking the winner", async () => {
    const login = await createAdminAndLogin(service);
    const oldToken = login.data.refreshToken;
    await service.refreshSession({ refreshToken: oldToken });

    const instanceB = new AuthServiceClass(new PrismaAuthRepository(), mailer);
    const error = await instanceB
      .refreshSession({ refreshToken: oldToken })
      .catch((caught: unknown) => caught);
    expect(error).toMatchObject({
      statusCode: 409,
      code: ErrorCodes.REFRESH_CONCURRENT,
    });
    expect(error).not.toHaveProperty("data");
    expect(
      await prisma.refreshToken.count({ where: { revokedAt: null } }),
    ).toBe(1);
    expect(
      await prisma.refreshSession.count({ where: { revokedAt: null } }),
    ).toBe(1);
    expect(await prisma.refreshRotation.count()).toBe(1);
  });

  it("committed rotation with a lost response: retries during marker validity return no credentials and keep R2 usable", async () => {
    const login = await createAdminAndLogin(service);
    const oldToken = login.data.refreshToken;
    // Winner commits but its HTTP response is permanently lost.
    const winning = await service.refreshSession({ refreshToken: oldToken });

    const retryingInstance = new AuthServiceClass(
      new PrismaAuthRepository(),
      mailer,
    );
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const error = await retryingInstance
        .refreshSession({ refreshToken: oldToken })
        .catch((caught: unknown) => caught);
      expect(error).toMatchObject({
        statusCode: 409,
        code: ErrorCodes.REFRESH_CONCURRENT,
      });
      expect(error).not.toHaveProperty("data");
    }
    expect(
      await prisma.refreshToken.count({ where: { revokedAt: null } }),
    ).toBe(1);
    expect(
      await prisma.refreshSession.count({ where: { revokedAt: null } }),
    ).toBe(1);

    // The winning replacement credential was never returned to old-token
    // callers, but the winning session's R2 is still valid and usable.
    const continued = await service.refreshSession({
      refreshToken: winning.data.refreshToken,
    });
    expect(continued.data.refreshToken).toBeTruthy();
  });

  it("replay after the rotation marker expires revokes the whole family", async () => {
    const login = await createAdminAndLogin(service);
    const oldToken = login.data.refreshToken;
    const refreshed = await service.refreshSession({ refreshToken: oldToken });

    await prisma.refreshRotation.updateMany({
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    const error = await service
      .refreshSession({ refreshToken: oldToken })
      .catch((caught: unknown) => caught);
    expect(error).toMatchObject({
      statusCode: 401,
      code: ErrorCodes.INVALID_REFRESH_TOKEN,
    });
    expect(error).not.toHaveProperty("data");
    expect(
      await prisma.refreshToken.count({ where: { revokedAt: null } }),
    ).toBe(0);
    expect(
      await prisma.refreshSession.count({ where: { revokedAt: null } }),
    ).toBe(0);
    expect(await prisma.refreshRotation.count()).toBe(0);
    await expect(
      service.refreshSession({ refreshToken: refreshed.data.refreshToken }),
    ).rejects.toMatchObject({ statusCode: 401 });
    expect(refreshSessionSchema.parse({ refreshToken: oldToken })).toBeTruthy();
  });

  it("refresh commits first, then a concurrent logout blocks on the session row lock and revokes the new token", async () => {
    class PauseAfterRotationRepository extends PrismaAuthRepository {
      private pauseNext = true;
      private rotationCreated!: () => void;
      private readonly rotationCreatedPromise = new Promise<void>((resolve) => {
        this.rotationCreated = resolve;
      });
      private releaseRotation!: () => void;
      private readonly releaseRotationPromise = new Promise<void>((resolve) => {
        this.releaseRotation = resolve;
      });

      override async createRefreshRotation(
        data: { tokenHash: string; familyId: string; expiresAt: Date },
        client?: Parameters<PrismaAuthRepository["createRefreshRotation"]>[1],
      ) {
        const rotation = await super.createRefreshRotation(data, client);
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

    const repo = new PauseAfterRotationRepository();
    const racingService = new AuthServiceClass(repo, mailer);
    const login = await createAdminAndLogin(racingService);
    const oldToken = login.data.refreshToken;

    const refreshPromise = racingService.refreshSession({ refreshToken: oldToken });
    await repo.waitForRotation();
    const logoutPromise = racingService.logout({ refreshToken: oldToken });
    await new Promise((resolve) => setTimeout(resolve, 75));
    // Logout is blocked on the PostgreSQL row lock held by the rotation tx.
    expect(await prisma.refreshSession.count({ where: { revokedAt: null } })).toBe(
      1,
    );
    repo.allowCommit();
    const refreshed = await refreshPromise;
    await logoutPromise;

    expect(
      await prisma.refreshToken.count({ where: { revokedAt: null } }),
    ).toBe(0);
    expect(
      await prisma.refreshSession.count({ where: { revokedAt: null } }),
    ).toBe(0);
    expect(await prisma.refreshRotation.count()).toBe(0);
    await expect(
      racingService.refreshSession({ refreshToken: refreshed.data.refreshToken }),
    ).rejects.toMatchObject({ statusCode: 401 });
  });

  it("rolls back a failed rotation transaction on real PostgreSQL", async () => {
    class FailOnceRepository extends PrismaAuthRepository {
      failNext = true;
      override async createRefreshRotation(
        data: { tokenHash: string; familyId: string; expiresAt: Date },
        client?: Parameters<PrismaAuthRepository["createRefreshRotation"]>[1],
      ) {
        if (this.failNext) {
          this.failNext = false;
          throw new Error("simulated PostgreSQL write failure");
        }
        return super.createRefreshRotation(data, client);
      }
    }

    const repo = new FailOnceRepository();
    const failingService = new AuthServiceClass(repo, mailer);
    const login = await createAdminAndLogin(failingService);
    const oldToken = login.data.refreshToken;

    await expect(
      failingService.refreshSession({ refreshToken: oldToken }),
    ).rejects.toThrow("simulated PostgreSQL write failure");

    expect(await prisma.refreshToken.count()).toBe(1);
    expect(
      await prisma.refreshToken.count({ where: { revokedAt: null } }),
    ).toBe(1);
    expect(await prisma.refreshRotation.count()).toBe(0);

    const retry = await failingService.refreshSession({ refreshToken: oldToken });
    expect(retry.data.refreshToken).toBeTruthy();
    expect(
      await prisma.refreshToken.count({ where: { revokedAt: null } }),
    ).toBe(1);
  });
});
