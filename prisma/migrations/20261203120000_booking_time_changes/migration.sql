-- CreateEnum
CREATE TYPE "TimeChangeStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED', 'WITHDRAWN');

-- CreateTable
CREATE TABLE "BookingTimeChange" (
    "id" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "requestedById" TEXT NOT NULL,
    "dateTime" TIMESTAMP(3) NOT NULL,
    "durationHours" INTEGER NOT NULL,
    "totalAmount" INTEGER NOT NULL,
    "status" "TimeChangeStatus" NOT NULL DEFAULT 'PENDING',
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BookingTimeChange_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BookingTimeChange_bookingId_status_idx" ON "BookingTimeChange"("bookingId", "status");

-- AddForeignKey
ALTER TABLE "BookingTimeChange" ADD CONSTRAINT "BookingTimeChange_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "Booking"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookingTimeChange" ADD CONSTRAINT "BookingTimeChange_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookingTimeChange" ADD CONSTRAINT "BookingTimeChange_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

