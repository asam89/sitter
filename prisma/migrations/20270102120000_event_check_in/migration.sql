-- CreateTable
CREATE TABLE "EventCheckIn" (
    "id" TEXT NOT NULL,
    "waiver" TEXT NOT NULL,
    "details" TEXT,
    "waiverVersion" TEXT NOT NULL,
    "waiverText" TEXT NOT NULL,
    "purgeAfter" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EventCheckIn_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "EventCheckIn_createdAt_idx" ON "EventCheckIn"("createdAt");

-- CreateIndex
CREATE INDEX "EventCheckIn_purgeAfter_idx" ON "EventCheckIn"("purgeAfter");
