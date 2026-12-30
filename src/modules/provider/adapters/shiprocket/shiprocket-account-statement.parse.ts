import { Prisma } from "@prisma/client";

/**
 * Shiprocket account statement (passbook) row — wallet debit/credit ledger.
 * Query: GET /v1/external/account/details/statement?from&to&page&per_page&search
 */
export type ShiprocketStatementEntry = {
  transactionId: string | null;
  orderId: string | null;
  channelOrderId: string | null;
  awbCode: string | null;
  returnAwbCode: string | null;
  action: string | null;
  charge: string | null;
  description: string | null;
  debitAmount: Prisma.Decimal | null;
  creditAmount: Prisma.Decimal | null;
  balanceAmount: Prisma.Decimal | null;
  createdAt: string | null;
};

export type ShiprocketStatementParseResult = {
  entries: ShiprocketStatementEntry[];
  malformed: boolean;
};

function readString(value: unknown): string | null {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  return null;
}

function readMoney(value: unknown): Prisma.Decimal | null {
  if (value == null || value === "") {
    return null;
  }
  if (typeof value === "number") {
    return Number.isFinite(value) ? new Prisma.Decimal(value) : null;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed.length === 0) {
      return null;
    }
    try {
      const decimal = new Prisma.Decimal(trimmed);
      return decimal.isFinite() ? decimal : null;
    } catch {
      return null;
    }
  }
  return null;
}

function parseEntry(raw: unknown): ShiprocketStatementEntry | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }
  const row = raw as Record<string, unknown>;
  return {
    transactionId: readString(row.transaction_id),
    orderId: readString(row.order_id),
    channelOrderId: readString(row.channel_order_id),
    awbCode: readString(row.awb_code),
    returnAwbCode: readString(row.return_awb_code),
    action: readString(row.action),
    charge: readString(row.charge) ?? (row.charge != null ? String(row.charge) : null),
    description: readString(row.description),
    debitAmount: readMoney(row.debit_amount),
    creditAmount: readMoney(row.credit_amount),
    balanceAmount: readMoney(row.balance_amount),
    createdAt: readString(row.created_at),
  };
}

export function parseShiprocketAccountStatement(
  body: unknown,
): ShiprocketStatementParseResult {
  if (!body || typeof body !== "object") {
    return { entries: [], malformed: true };
  }

  const root = body as Record<string, unknown>;
  const data = root.data;
  if (!Array.isArray(data)) {
    return { entries: [], malformed: true };
  }

  const entries: ShiprocketStatementEntry[] = [];
  let malformed = false;
  for (const item of data) {
    const parsed = parseEntry(item);
    if (!parsed) {
      malformed = true;
      continue;
    }
    entries.push(parsed);
  }

  return { entries, malformed };
}

export type ShiprocketStatementMatchKeys = {
  awbCode?: string | null;
  orderId?: string | null;
  channelOrderId?: string | null;
};

export function matchShiprocketStatementEntries(
  entries: ShiprocketStatementEntry[],
  keys: ShiprocketStatementMatchKeys,
): ShiprocketStatementEntry[] {
  const awb = keys.awbCode?.trim() || null;
  const orderId = keys.orderId?.trim() || null;
  const channelOrderId = keys.channelOrderId?.trim() || null;

  return entries.filter((entry) => {
    if (awb && entry.awbCode === awb) {
      return true;
    }
    if (orderId && entry.orderId === orderId) {
      return true;
    }
    if (channelOrderId && entry.channelOrderId === channelOrderId) {
      return true;
    }
    return false;
  });
}

/**
 * Net wallet impact for matched rows: sum(debits) - sum(credits).
 * Dedupes by transactionId when present so duplicate statement rows are not double-counted.
 */
export function summarizeShiprocketStatementNet(input: {
  entries: ShiprocketStatementEntry[];
}): {
  debitTotal: Prisma.Decimal;
  creditTotal: Prisma.Decimal;
  netDebit: Prisma.Decimal;
  entryCount: number;
} {
  const seen = new Set<string>();
  let debitTotal = new Prisma.Decimal(0);
  let creditTotal = new Prisma.Decimal(0);
  let counted = 0;

  for (const entry of input.entries) {
    const dedupeKey =
      entry.transactionId ??
      [
        entry.awbCode ?? "",
        entry.createdAt ?? "",
        entry.debitAmount?.toFixed(2) ?? "",
        entry.creditAmount?.toFixed(2) ?? "",
        entry.description ?? "",
      ].join("|");
    if (seen.has(dedupeKey)) {
      continue;
    }
    seen.add(dedupeKey);
    counted += 1;
    if (entry.debitAmount != null) {
      debitTotal = debitTotal.add(entry.debitAmount);
    }
    if (entry.creditAmount != null) {
      creditTotal = creditTotal.add(entry.creditAmount);
    }
  }

  return {
    debitTotal,
    creditTotal,
    netDebit: debitTotal.sub(creditTotal),
    entryCount: counted,
  };
}
