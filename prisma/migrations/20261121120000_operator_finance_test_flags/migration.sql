-- Operator-controlled first-live finance test isolation (default excludes from admin aggregates).
ALTER TABLE "Payment"
ADD COLUMN "isOperatorFinanceTest" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "Refund"
ADD COLUMN "isOperatorFinanceTest" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "LedgerEntry"
ADD COLUMN "isOperatorFinanceTest" BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX "Payment_isOperatorFinanceTest_idx" ON "Payment"("isOperatorFinanceTest");
CREATE INDEX "Refund_isOperatorFinanceTest_idx" ON "Refund"("isOperatorFinanceTest");
CREATE INDEX "LedgerEntry_isOperatorFinanceTest_idx" ON "LedgerEntry"("isOperatorFinanceTest");