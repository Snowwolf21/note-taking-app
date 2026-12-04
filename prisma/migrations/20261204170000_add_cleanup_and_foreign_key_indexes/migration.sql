-- CreateIndex
CREATE INDEX "AuthSession_createdAt_idx" ON "AuthSession"("createdAt");

-- CreateIndex
CREATE INDEX "LinkedInPost_noteId_idx" ON "LinkedInPost"("noteId");

-- CreateIndex
CREATE INDEX "PasswordResetToken_expiresAt_idx" ON "PasswordResetToken"("expiresAt");

-- CreateIndex
CREATE INDEX "SocialPost_noteId_idx" ON "SocialPost"("noteId");

-- CreateIndex
CREATE INDEX "SocialPost_accountId_idx" ON "SocialPost"("accountId");

-- CreateIndex
CREATE INDEX "UsedRefreshToken_expiresAt_idx" ON "UsedRefreshToken"("expiresAt");
