-- AlterTable
ALTER TABLE "EventCheckIn" ADD COLUMN     "familyToken" TEXT;

-- CreateTable
CREATE TABLE "CareChild" (
    "id" TEXT NOT NULL,
    "checkInId" TEXT NOT NULL,
    "childIndex" INTEGER NOT NULL,
    "token" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CareChild_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CareVisit" (
    "id" TEXT NOT NULL,
    "childId" TEXT NOT NULL,
    "activeKey" TEXT,
    "checkedInAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "checkedInById" TEXT,
    "checkedOutAt" TIMESTAMP(3),
    "checkedOutById" TEXT,
    "handedTo" TEXT,

    CONSTRAINT "CareVisit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CareChild_token_key" ON "CareChild"("token");

-- CreateIndex
CREATE UNIQUE INDEX "CareChild_checkInId_childIndex_key" ON "CareChild"("checkInId", "childIndex");

-- CreateIndex
CREATE UNIQUE INDEX "CareVisit_activeKey_key" ON "CareVisit"("activeKey");

-- CreateIndex
CREATE INDEX "CareVisit_childId_idx" ON "CareVisit"("childId");

-- CreateIndex
CREATE INDEX "CareVisit_checkedInAt_idx" ON "CareVisit"("checkedInAt");

-- CreateIndex
CREATE UNIQUE INDEX "EventCheckIn_familyToken_key" ON "EventCheckIn"("familyToken");

-- AddForeignKey
ALTER TABLE "CareChild" ADD CONSTRAINT "CareChild_checkInId_fkey" FOREIGN KEY ("checkInId") REFERENCES "EventCheckIn"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CareVisit" ADD CONSTRAINT "CareVisit_childId_fkey" FOREIGN KEY ("childId") REFERENCES "CareChild"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CareVisit" ADD CONSTRAINT "CareVisit_checkedInById_fkey" FOREIGN KEY ("checkedInById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CareVisit" ADD CONSTRAINT "CareVisit_checkedOutById_fkey" FOREIGN KEY ("checkedOutById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

