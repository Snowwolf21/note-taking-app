-- AlterTable
ALTER TABLE "User" ADD COLUMN "emailVerifiedAt" DATETIME;

-- CreateTable
CREATE TABLE "EmailVerificationCode" (
    "userId" TEXT NOT NULL PRIMARY KEY,
    "codeHash" TEXT NOT NULL,
    "expiresAt" DATETIME NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EmailVerificationCode_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "EmailVerificationCode_expiresAt_idx" ON "EmailVerificationCode"("expiresAt");


-- Google and LinkedIn only sign people in with an address they have verified, so an account linked to one of them
-- has a verified email. Password-only accounts stay unverified until their owner enters a code.
UPDATE "User"
SET "emailVerifiedAt" = (SELECT MIN("createdAt") FROM "OAuthIdentity" WHERE "OAuthIdentity"."userId" = "User"."id")
WHERE EXISTS (SELECT 1 FROM "OAuthIdentity" WHERE "OAuthIdentity"."userId" = "User"."id");
