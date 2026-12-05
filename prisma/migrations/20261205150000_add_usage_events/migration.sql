-- CreateTable
CREATE TABLE "UsageEvent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "provider" TEXT NOT NULL,
    "feature" TEXT NOT NULL,
    "userId" TEXT,
    "units" INTEGER NOT NULL DEFAULT 1,
    "ok" BOOLEAN NOT NULL
);

-- CreateIndex
CREATE INDEX "UsageEvent_createdAt_idx" ON "UsageEvent"("createdAt");

-- CreateIndex
CREATE INDEX "UsageEvent_provider_feature_createdAt_idx" ON "UsageEvent"("provider", "feature", "createdAt");

