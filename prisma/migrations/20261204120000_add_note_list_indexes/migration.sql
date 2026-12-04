-- DropIndex
DROP INDEX "Note_guestId_idx";

-- CreateIndex
CREATE INDEX "Note_userId_deletedAt_updatedAt_idx" ON "Note"("userId", "deletedAt", "updatedAt");

-- CreateIndex
CREATE INDEX "Note_guestId_deletedAt_updatedAt_idx" ON "Note"("guestId", "deletedAt", "updatedAt");
