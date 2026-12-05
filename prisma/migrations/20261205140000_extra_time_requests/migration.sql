-- CreateEnum
CREATE TYPE "ExtraTimeStatus" AS ENUM ('PENDING', 'DISPUTED', 'PAID', 'CANCELLED');

-- CreateTable
CREATE TABLE "ExtraTimeRequest" (
    "id" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "requestedById" TEXT NOT NULL,
    "actualEndTime" TIMESTAMP(3) NOT NULL,
    "extraMinutes" INTEGER NOT NULL,
    "billedMinutes" INTEGER NOT NULL,
    "hourlyRate" INTEGER NOT NULL,
    "extraChildHourly" INTEGER NOT NULL,
    "sitterAmount" INTEGER NOT NULL,
    "platformFeeAmount" INTEGER NOT NULL,
    "totalAmount" INTEGER NOT NULL,
    "sitterNote" TEXT,
    "status" "ExtraTimeStatus" NOT NULL DEFAULT 'PENDING',
    "paymentMethod" "PaymentMethod",
    "stripePaymentIntentId" TEXT,
    "paidAt" TIMESTAMP(3),
    "paidRecordedById" TEXT,
    "parentNote" TEXT,
    "resolvedById" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "sitterPaidAt" TIMESTAMP(3),
    "sitterPaidRecordedById" TEXT,
    "sitterPaidNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ExtraTimeRequest_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ExtraTimeRequest_stripePaymentIntentId_key" ON "ExtraTimeRequest"("stripePaymentIntentId");

-- CreateIndex
CREATE INDEX "ExtraTimeRequest_bookingId_idx" ON "ExtraTimeRequest"("bookingId");

-- CreateIndex
CREATE INDEX "ExtraTimeRequest_status_idx" ON "ExtraTimeRequest"("status");

-- AddForeignKey
ALTER TABLE "ExtraTimeRequest" ADD CONSTRAINT "ExtraTimeRequest_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE;
