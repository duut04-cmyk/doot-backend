import { ProviderHttpClient } from "../provider-http-client.js";
import type { AdapterExecutionContext } from "../provider-adapter.types.js";
import {
  SHIPROCKET_ACCOUNT_STATEMENT_PATH,
  SHIPROCKET_JSON_READ_HEADERS,
  SHIPROCKET_WALLET_BALANCE_PATH,
} from "./shiprocket.constants.js";
import {
  ShiprocketAuthService,
  shiprocketAuthService,
} from "./shiprocket-auth.service.js";
import { shiprocketAuthenticatedReadRequest } from "./shiprocket-authenticated-http.util.js";
import { assertShiprocketReadHttpSuccess } from "./shiprocket-read-http.util.js";
import {
  parseShiprocketAccountStatement,
  type ShiprocketStatementEntry,
  type ShiprocketStatementParseResult,
} from "./shiprocket-account-statement.parse.js";

export type ShiprocketWalletBalance = {
  balanceAmount: number | null;
  currency: "INR";
  raw: unknown;
};

export type ShiprocketAccountStatementQuery = {
  /** YYYY-MM-DD */
  from?: string;
  /** YYYY-MM-DD */
  to?: string;
  page?: number;
  perPage?: number;
  /** Search AWB or channel order id (documented). */
  search?: string;
};

export type ShiprocketAccountStatementResult = ShiprocketStatementParseResult & {
  raw: unknown;
};

function buildStatementPath(query: ShiprocketAccountStatementQuery): string {
  const params = new URLSearchParams();
  if (query.from) params.set("from", query.from);
  if (query.to) params.set("to", query.to);
  if (query.page != null) params.set("page", String(query.page));
  if (query.perPage != null) params.set("per_page", String(query.perPage));
  if (query.search) params.set("search", query.search);
  const qs = params.toString();
  return qs.length > 0
    ? `${SHIPROCKET_ACCOUNT_STATEMENT_PATH}?${qs}`
    : SHIPROCKET_ACCOUNT_STATEMENT_PATH;
}

export class ShiprocketAccountService {
  constructor(
    private readonly http: ProviderHttpClient = new ProviderHttpClient(),
    private readonly auth: ShiprocketAuthService = shiprocketAuthService,
  ) {}

  async getWalletBalance(
    ctx: AdapterExecutionContext,
  ): Promise<ShiprocketWalletBalance> {
    const response = await shiprocketAuthenticatedReadRequest({
      http: this.http,
      auth: this.auth,
      config: ctx.config,
      requestId: ctx.requestId,
      operation: "healthCheck",
      resourceLabel: "wallet-balance",
      allowErrorResponseBody: true,
      request: {
        method: "GET",
        path: SHIPROCKET_WALLET_BALANCE_PATH,
        headers: SHIPROCKET_JSON_READ_HEADERS,
      },
    });

    assertShiprocketReadHttpSuccess({
      operation: "healthCheck",
      requestId: ctx.requestId,
      status: response.status,
      resourceLabel: "wallet-balance",
    });

    const body = response.data;
    const data =
      body && typeof body === "object" && !Array.isArray(body)
        ? ((body as Record<string, unknown>).data ?? body)
        : body;
    const record =
      data && typeof data === "object" && !Array.isArray(data)
        ? (data as Record<string, unknown>)
        : {};

    const rawAmount = record.balance_amount;
    const balanceAmount =
      typeof rawAmount === "number"
        ? rawAmount
        : typeof rawAmount === "string"
          ? Number.parseFloat(rawAmount)
          : null;

    return {
      balanceAmount: Number.isFinite(balanceAmount) ? balanceAmount : null,
      currency: "INR",
      raw: body,
    };
  }

  /**
   * Read-only freight wallet statement. Never expose to customers.
   * Documented params only: from, to, page, per_page, search.
   */
  async getAccountStatement(
    ctx: AdapterExecutionContext,
    query: ShiprocketAccountStatementQuery = {},
  ): Promise<ShiprocketAccountStatementResult> {
    const response = await shiprocketAuthenticatedReadRequest({
      http: this.http,
      auth: this.auth,
      config: ctx.config,
      requestId: ctx.requestId,
      operation: "healthCheck",
      resourceLabel: "account-statement",
      allowErrorResponseBody: true,
      request: {
        method: "GET",
        path: buildStatementPath(query),
        headers: SHIPROCKET_JSON_READ_HEADERS,
      },
    });

    assertShiprocketReadHttpSuccess({
      operation: "healthCheck",
      requestId: ctx.requestId,
      status: response.status,
      resourceLabel: "account-statement",
    });

    const parsed = parseShiprocketAccountStatement(response.data);
    return {
      ...parsed,
      raw: response.data,
    };
  }
}

export const shiprocketAccountService = new ShiprocketAccountService();

export type { ShiprocketStatementEntry };
