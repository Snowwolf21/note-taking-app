-- Only the newest code per email has ever been usable; drop older rows so email can be unique.
DELETE FROM "PasswordResetToken"
WHERE "rowid" NOT IN (SELECT MAX("rowid") FROM "PasswordResetToken" GROUP BY "email");

-- DropIndex
DROP INDEX "PasswordResetToken_token_key";

-- CreateIndex
CREATE UNIQUE INDEX "PasswordResetToken_email_key" ON "PasswordResetToken"("email");

-- CreateIndex
CREATE INDEX "PasswordResetToken_userId_idx" ON "PasswordResetToken"("userId");
