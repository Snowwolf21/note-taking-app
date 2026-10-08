ALTER TABLE "Note" ADD COLUMN "guestId" TEXT;

CREATE INDEX "Note_guestId_idx" ON "Note"("guestId");
