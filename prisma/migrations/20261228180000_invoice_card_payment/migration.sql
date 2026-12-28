-- AlterTable
ALTER TABLE "Invoice" ADD COLUMN     "allowCard" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "payToken" TEXT,
ADD COLUMN     "stripeCheckoutSessionId" TEXT,
ADD COLUMN     "stripePaymentIntentId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_payToken_key" ON "Invoice"("payToken");

