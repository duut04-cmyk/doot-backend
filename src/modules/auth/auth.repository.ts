import type {
  EmailVerificationOtp,
  OAuthAccount,
  OAuthProvider,
  PasswordResetOtp,
  PasswordResetVerificationToken,
  Prisma,
  RefreshRotation,
  RefreshSession,
  RefreshToken,
  User,
} from "@prisma/client";
import { Prisma as PrismaNamespace } from "@prisma/client";
import { getPrismaClient } from "../../config/database.js";
import type {
  CreateOAuthAccountData,
  CreatePasswordResetOtpData,
  CreatePasswordResetVerificationTokenData,
  CreateRefreshTokenData,
  CreateUserData,
  UpdateUserData,
} from "./auth.types.js";

export type AuthDbClient =
  | Prisma.TransactionClient
  | ReturnType<typeof getPrismaClient>;

const authenticatedUserSelect = {
  id: true,
  name: true,
  email: true,
  phoneCountryCode: true,
  phoneNumber: true,
  emailVerified: true,
  status: true,
  role: true,
} as const;

export type AuthenticatedUserRecord = Prisma.UserGetPayload<{
  select: typeof authenticatedUserSelect;
}>;

export interface IAuthRepository {
  withTransaction<T>(
    fn: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T>;
  findUserByEmail(email: string, client?: AuthDbClient): Promise<User | null>;
  findUserById(userId: string, client?: AuthDbClient): Promise<User | null>;
  findAuthenticatedUserById(
    userId: string,
    client?: AuthDbClient,
  ): Promise<AuthenticatedUserRecord | null>;
  createUser(data: CreateUserData, client?: AuthDbClient): Promise<User>;
  updateUser(
    userId: string,
    data: UpdateUserData,
    client?: AuthDbClient,
  ): Promise<User>;
  findLatestVerificationOtp(
    userId: string,
    client?: AuthDbClient,
  ): Promise<EmailVerificationOtp | null>;
  findLatestActiveVerificationOtp(
    userId: string,
    client?: AuthDbClient,
  ): Promise<EmailVerificationOtp | null>;
  invalidateVerificationOtps(
    userId: string,
    client?: AuthDbClient,
  ): Promise<void>;
  createVerificationOtp(
    data: {
      userId: string;
      otpHash: string;
      expiresAt: Date;
    },
    client?: AuthDbClient,
  ): Promise<EmailVerificationOtp>;
  markVerificationOtpUsed(
    otpId: string,
    client?: AuthDbClient,
  ): Promise<EmailVerificationOtp>;
  /** Atomically consume an unused, unexpired verification OTP. */
  claimVerificationOtp(
    otpId: string,
    client?: AuthDbClient,
  ): Promise<EmailVerificationOtp | null>;
  incrementVerificationOtpAttempts(
    otpId: string,
    client?: AuthDbClient,
  ): Promise<EmailVerificationOtp>;
  createRefreshToken(
    data: CreateRefreshTokenData,
    client?: AuthDbClient,
  ): Promise<RefreshToken>;
  findRefreshTokenByHash(
    tokenHash: string,
    client?: AuthDbClient,
  ): Promise<RefreshToken | null>;
  /**
   * Atomically revoke a still-active, unexpired token. Returns null if another
   * request already claimed/revoked it or it expired.
   */
  claimRefreshToken(
    tokenId: string,
    client?: AuthDbClient,
  ): Promise<RefreshToken | null>;
  revokeRefreshToken(
    tokenId: string,
    client?: AuthDbClient,
  ): Promise<RefreshToken>;
  revokeRefreshTokenFamily(
    familyId: string,
    client?: AuthDbClient,
  ): Promise<void>;
  revokeAllRefreshTokens(userId: string, client?: AuthDbClient): Promise<void>;
  createRefreshSession(
    data: { id: string; userId: string },
    client?: AuthDbClient,
  ): Promise<RefreshSession>;
  findRefreshSessionById(
    id: string,
    client?: AuthDbClient,
  ): Promise<RefreshSession | null>;
  /**
   * Serializes refresh rotations and logout for one session family using a
   * PostgreSQL `SELECT ... FOR UPDATE` row lock. Must run inside a transaction.
   */
  lockRefreshSessionForUpdate(
    id: string,
    client: AuthDbClient,
  ): Promise<RefreshSession | null>;
  revokeRefreshSession(id: string, client?: AuthDbClient): Promise<void>;
  revokeAllRefreshSessions(userId: string, client?: AuthDbClient): Promise<void>;
  createRefreshRotation(
    data: { tokenHash: string; familyId: string; expiresAt: Date },
    client?: AuthDbClient,
  ): Promise<RefreshRotation>;
  findRefreshRotationByTokenHash(
    tokenHash: string,
    client?: AuthDbClient,
  ): Promise<RefreshRotation | null>;
  deleteRefreshRotationsForFamily(
    familyId: string,
    client?: AuthDbClient,
  ): Promise<void>;
  cleanupExpiredRefreshRotations(
    now: Date,
    client?: AuthDbClient,
  ): Promise<void>;
  findLatestPasswordResetOtp(
    userId: string,
    client?: AuthDbClient,
  ): Promise<PasswordResetOtp | null>;
  findLatestActivePasswordResetOtp(
    userId: string,
    client?: AuthDbClient,
  ): Promise<PasswordResetOtp | null>;
  invalidatePasswordResetOtps(
    userId: string,
    client?: AuthDbClient,
  ): Promise<void>;
  createPasswordResetOtp(
    data: CreatePasswordResetOtpData,
    client?: AuthDbClient,
  ): Promise<PasswordResetOtp>;
  incrementPasswordResetOtpAttempts(
    otpId: string,
    maxAttempts: number,
    client?: AuthDbClient,
  ): Promise<PasswordResetOtp | null>;
  consumePasswordResetOtp(
    otpId: string,
    client?: AuthDbClient,
  ): Promise<PasswordResetOtp | null>;
  invalidatePasswordResetVerificationTokens(
    userId: string,
    client?: AuthDbClient,
  ): Promise<void>;
  createPasswordResetVerificationToken(
    data: CreatePasswordResetVerificationTokenData,
    client?: AuthDbClient,
  ): Promise<PasswordResetVerificationToken>;
  findPasswordResetVerificationTokenByHash(
    tokenHash: string,
    client?: AuthDbClient,
  ): Promise<PasswordResetVerificationToken | null>;
  markPasswordResetVerificationTokenUsed(
    tokenId: string,
    client?: AuthDbClient,
  ): Promise<PasswordResetVerificationToken | null>;
  updateUserPassword(
    userId: string,
    passwordHash: string,
    client?: AuthDbClient,
  ): Promise<User>;
  findOAuthAccount(
    provider: OAuthProvider,
    providerAccountId: string,
    client?: AuthDbClient,
  ): Promise<(OAuthAccount & { user: User }) | null>;
  createOAuthAccount(
    data: CreateOAuthAccountData,
    client?: AuthDbClient,
  ): Promise<OAuthAccount>;
  createUserWithOAuthAccount(input: {
    user: CreateUserData;
    oauth: Omit<CreateOAuthAccountData, "userId">;
  }): Promise<{ user: User; oauthAccount: OAuthAccount }>;
}

export class AuthRepository implements IAuthRepository {
  private db(client?: AuthDbClient) {
    return client ?? getPrismaClient();
  }

  async withTransaction<T>(
    fn: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return getPrismaClient().$transaction(fn);
  }

  findUserByEmail(email: string, client?: AuthDbClient): Promise<User | null> {
    return this.db(client).user.findUnique({ where: { email } });
  }

  findUserById(userId: string, client?: AuthDbClient): Promise<User | null> {
    return this.db(client).user.findUnique({ where: { id: userId } });
  }

  findAuthenticatedUserById(
    userId: string,
    client?: AuthDbClient,
  ): Promise<AuthenticatedUserRecord | null> {
    return this.db(client).user.findUnique({
      where: { id: userId },
      select: authenticatedUserSelect,
    });
  }

  createUser(data: CreateUserData, client?: AuthDbClient): Promise<User> {
    return this.db(client).user.create({
      data: {
        name: data.name,
        email: data.email,
        phoneCountryCode: data.phoneCountryCode ?? null,
        phoneNumber: data.phoneNumber ?? null,
        passwordHash: data.passwordHash ?? null,
        emailVerified: data.emailVerified ?? false,
      },
    });
  }

  updateUser(
    userId: string,
    data: UpdateUserData,
    client?: AuthDbClient,
  ): Promise<User> {
    return this.db(client).user.update({
      where: { id: userId },
      data,
    });
  }

  findLatestVerificationOtp(
    userId: string,
    client?: AuthDbClient,
  ): Promise<EmailVerificationOtp | null> {
    return this.db(client).emailVerificationOtp.findFirst({
      where: { userId },
      orderBy: { createdAt: "desc" },
    });
  }

  findLatestActiveVerificationOtp(
    userId: string,
    client?: AuthDbClient,
  ): Promise<EmailVerificationOtp | null> {
    return this.db(client).emailVerificationOtp.findFirst({
      where: {
        userId,
        usedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: "desc" },
    });
  }

  async invalidateVerificationOtps(
    userId: string,
    client?: AuthDbClient,
  ): Promise<void> {
    await this.db(client).emailVerificationOtp.updateMany({
      where: {
        userId,
        usedAt: null,
      },
      data: {
        usedAt: new Date(),
      },
    });
  }

  createVerificationOtp(
    data: {
      userId: string;
      otpHash: string;
      expiresAt: Date;
    },
    client?: AuthDbClient,
  ): Promise<EmailVerificationOtp> {
    return this.db(client).emailVerificationOtp.create({
      data: {
        userId: data.userId,
        otpHash: data.otpHash,
        expiresAt: data.expiresAt,
        attempts: 0,
      },
    });
  }

  markVerificationOtpUsed(
    otpId: string,
    client?: AuthDbClient,
  ): Promise<EmailVerificationOtp> {
    return this.db(client).emailVerificationOtp.update({
      where: { id: otpId },
      data: { usedAt: new Date() },
    });
  }

  async claimVerificationOtp(
    otpId: string,
    client?: AuthDbClient,
  ): Promise<EmailVerificationOtp | null> {
    const db = this.db(client);
    const result = await db.emailVerificationOtp.updateMany({
      where: {
        id: otpId,
        usedAt: null,
        expiresAt: { gt: new Date() },
      },
      data: { usedAt: new Date() },
    });
    if (result.count === 0) {
      return null;
    }
    return db.emailVerificationOtp.findUnique({ where: { id: otpId } });
  }

  incrementVerificationOtpAttempts(
    otpId: string,
    client?: AuthDbClient,
  ): Promise<EmailVerificationOtp> {
    return this.db(client).emailVerificationOtp.update({
      where: { id: otpId },
      data: { attempts: { increment: 1 } },
    });
  }

  createRefreshToken(
    data: CreateRefreshTokenData,
    client?: AuthDbClient,
  ): Promise<RefreshToken> {
    return this.db(client).refreshToken.create({
      data: {
        userId: data.userId,
        familyId: data.familyId,
        tokenHash: data.tokenHash,
        expiresAt: data.expiresAt,
      },
    });
  }

  findRefreshTokenByHash(
    tokenHash: string,
    client?: AuthDbClient,
  ): Promise<RefreshToken | null> {
    return this.db(client).refreshToken.findUnique({
      where: { tokenHash },
    });
  }

  async claimRefreshToken(
    tokenId: string,
    client?: AuthDbClient,
  ): Promise<RefreshToken | null> {
    const now = new Date();
    const result = await this.db(client).refreshToken.updateMany({
      where: {
        id: tokenId,
        revokedAt: null,
        expiresAt: { gt: now },
      },
      data: { revokedAt: now },
    });
    if (result.count === 0) {
      return null;
    }
    return this.db(client).refreshToken.findUnique({
      where: { id: tokenId },
    });
  }

  revokeRefreshToken(
    tokenId: string,
    client?: AuthDbClient,
  ): Promise<RefreshToken> {
    return this.db(client).refreshToken.update({
      where: { id: tokenId },
      data: { revokedAt: new Date() },
    });
  }

  async revokeRefreshTokenFamily(
    familyId: string,
    client?: AuthDbClient,
  ): Promise<void> {
    await this.db(client).refreshToken.updateMany({
      where: {
        familyId,
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
      },
    });
  }

  async revokeAllRefreshTokens(
    userId: string,
    client?: AuthDbClient,
  ): Promise<void> {
    await this.db(client).refreshToken.updateMany({
      where: {
        userId,
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
      },
    });
  }

  createRefreshSession(
    data: { id: string; userId: string },
    client?: AuthDbClient,
  ): Promise<RefreshSession> {
    return this.db(client).refreshSession.create({
      data: {
        id: data.id,
        userId: data.userId,
      },
    });
  }

  findRefreshSessionById(
    id: string,
    client?: AuthDbClient,
  ): Promise<RefreshSession | null> {
    return this.db(client).refreshSession.findUnique({
      where: { id },
    });
  }

  async lockRefreshSessionForUpdate(
    id: string,
    client: AuthDbClient,
  ): Promise<RefreshSession | null> {
    const rows = await this.db(client).$queryRaw<RefreshSession[]>`
      SELECT "id", "userId", "revokedAt", "createdAt", "updatedAt"
      FROM "RefreshSession"
      WHERE "id" = ${id}::uuid
      FOR UPDATE
    `;
    return rows[0] ?? null;
  }

  async revokeRefreshSession(
    id: string,
    client?: AuthDbClient,
  ): Promise<void> {
    await this.db(client).refreshSession.updateMany({
      where: { id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async revokeAllRefreshSessions(
    userId: string,
    client?: AuthDbClient,
  ): Promise<void> {
    await this.db(client).refreshSession.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  createRefreshRotation(
    data: { tokenHash: string; familyId: string; expiresAt: Date },
    client?: AuthDbClient,
  ): Promise<RefreshRotation> {
    return this.db(client).refreshRotation.create({
      data: {
        tokenHash: data.tokenHash,
        familyId: data.familyId,
        expiresAt: data.expiresAt,
      },
    });
  }

  findRefreshRotationByTokenHash(
    tokenHash: string,
    client?: AuthDbClient,
  ): Promise<RefreshRotation | null> {
    return this.db(client).refreshRotation.findUnique({
      where: { tokenHash },
    });
  }

  async deleteRefreshRotationsForFamily(
    familyId: string,
    client?: AuthDbClient,
  ): Promise<void> {
    await this.db(client).refreshRotation.deleteMany({
      where: { familyId },
    });
  }

  async cleanupExpiredRefreshRotations(
    now: Date,
    client?: AuthDbClient,
  ): Promise<void> {
    await this.db(client).refreshRotation.deleteMany({
      where: { expiresAt: { lt: now } },
    });
  }

  findLatestPasswordResetOtp(
    userId: string,
    client?: AuthDbClient,
  ): Promise<PasswordResetOtp | null> {
    return this.db(client).passwordResetOtp.findFirst({
      where: { userId },
      orderBy: { createdAt: "desc" },
    });
  }

  findLatestActivePasswordResetOtp(
    userId: string,
    client?: AuthDbClient,
  ): Promise<PasswordResetOtp | null> {
    return this.db(client).passwordResetOtp.findFirst({
      where: {
        userId,
        consumedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: "desc" },
    });
  }

  async invalidatePasswordResetOtps(
    userId: string,
    client?: AuthDbClient,
  ): Promise<void> {
    await this.db(client).passwordResetOtp.updateMany({
      where: {
        userId,
        consumedAt: null,
      },
      data: {
        consumedAt: new Date(),
      },
    });
  }

  createPasswordResetOtp(
    data: CreatePasswordResetOtpData,
    client?: AuthDbClient,
  ): Promise<PasswordResetOtp> {
    return this.db(client).passwordResetOtp.create({
      data: {
        userId: data.userId,
        codeHash: data.codeHash,
        expiresAt: data.expiresAt,
        maxAttempts: data.maxAttempts,
        attempts: 0,
      },
    });
  }

  async incrementPasswordResetOtpAttempts(
    otpId: string,
    maxAttempts: number,
    client?: AuthDbClient,
  ): Promise<PasswordResetOtp | null> {
    const db = this.db(client);
    const updated = await db.passwordResetOtp.updateMany({
      where: {
        id: otpId,
        consumedAt: null,
        attempts: { lt: maxAttempts },
      },
      data: { attempts: { increment: 1 } },
    });
    if (updated.count === 0) {
      return null;
    }
    return db.passwordResetOtp.findUnique({ where: { id: otpId } });
  }

  async consumePasswordResetOtp(
    otpId: string,
    client?: AuthDbClient,
  ): Promise<PasswordResetOtp | null> {
    const db = this.db(client);
    const consumedAt = new Date();
    const updated = await db.passwordResetOtp.updateMany({
      where: { id: otpId, consumedAt: null },
      data: { consumedAt },
    });
    if (updated.count === 0) {
      return null;
    }
    return db.passwordResetOtp.findUnique({ where: { id: otpId } });
  }

  async invalidatePasswordResetVerificationTokens(
    userId: string,
    client?: AuthDbClient,
  ): Promise<void> {
    await this.db(client).passwordResetVerificationToken.updateMany({
      where: {
        userId,
        usedAt: null,
      },
      data: {
        usedAt: new Date(),
      },
    });
  }

  createPasswordResetVerificationToken(
    data: CreatePasswordResetVerificationTokenData,
    client?: AuthDbClient,
  ): Promise<PasswordResetVerificationToken> {
    return this.db(client).passwordResetVerificationToken.create({
      data: {
        userId: data.userId,
        tokenHash: data.tokenHash,
        expiresAt: data.expiresAt,
      },
    });
  }

  findPasswordResetVerificationTokenByHash(
    tokenHash: string,
    client?: AuthDbClient,
  ): Promise<PasswordResetVerificationToken | null> {
    return this.db(client).passwordResetVerificationToken.findFirst({
      where: { tokenHash },
    });
  }

  async markPasswordResetVerificationTokenUsed(
    tokenId: string,
    client?: AuthDbClient,
  ): Promise<PasswordResetVerificationToken | null> {
    const db = this.db(client);
    const usedAt = new Date();
    const updated = await db.passwordResetVerificationToken.updateMany({
      where: { id: tokenId, usedAt: null },
      data: { usedAt },
    });
    if (updated.count === 0) {
      return null;
    }
    return db.passwordResetVerificationToken.findUnique({
      where: { id: tokenId },
    });
  }

  updateUserPassword(
    userId: string,
    passwordHash: string,
    client?: AuthDbClient,
  ): Promise<User> {
    return this.db(client).user.update({
      where: { id: userId },
      data: { passwordHash },
    });
  }

  findOAuthAccount(
    provider: OAuthProvider,
    providerAccountId: string,
    client?: AuthDbClient,
  ): Promise<(OAuthAccount & { user: User }) | null> {
    return this.db(client).oAuthAccount.findUnique({
      where: {
        provider_providerAccountId: {
          provider,
          providerAccountId,
        },
      },
      include: { user: true },
    });
  }

  createOAuthAccount(
    data: CreateOAuthAccountData,
    client?: AuthDbClient,
  ): Promise<OAuthAccount> {
    return this.db(client).oAuthAccount.create({
      data: {
        userId: data.userId,
        provider: data.provider,
        providerAccountId: data.providerAccountId,
      },
    });
  }

  async createUserWithOAuthAccount(input: {
    user: CreateUserData;
    oauth: Omit<CreateOAuthAccountData, "userId">;
  }): Promise<{ user: User; oauthAccount: OAuthAccount }> {
    return this.withTransaction(async (tx) => {
      const user = await this.createUser(input.user, tx);
      const oauthAccount = await this.createOAuthAccount(
        {
          userId: user.id,
          provider: input.oauth.provider,
          providerAccountId: input.oauth.providerAccountId,
        },
        tx,
      );
      return { user, oauthAccount };
    });
  }
}

export function isUniqueConstraintError(error: unknown): boolean {
  if (
    error instanceof PrismaNamespace.PrismaClientKnownRequestError &&
    error.code === "P2002"
  ) {
    return true;
  }

  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code: unknown }).code === "P2002"
  );
}

export const authRepository = new AuthRepository();
