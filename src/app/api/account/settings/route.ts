import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { getCurrentUser } from '@/lib/auth';
import { apiRoute } from '@/lib/api-handler';
import { createErrorResponse } from '@/lib/api-response';

// The same values the theme script in app/layout.tsx accepts.
const UpdateSettingsSchema = z.object({
  colorTheme: z.enum(['dark', 'light', 'sepia', 'slate'], { message: 'Unknown color theme' }).optional(),
  fontTheme: z.enum(['sans', 'serif', 'mono'], { message: 'Unknown font' }).optional(),
}).refine(({ colorTheme, fontTheme }) => colorTheme || fontTheme, { message: 'Choose a color theme or font' });

/** Saves the color theme and font. Fields left out keep their value. */
export const PATCH = apiRoute({ name: 'account/settings', readBody: true }, async ({ body, requestId }) => {
  const currentUser = await getCurrentUser();
  if (!currentUser) return createErrorResponse('Sign in to save settings.', 401, requestId);
  const parsed = UpdateSettingsSchema.safeParse(body);
  if (!parsed.success) return createErrorResponse(parsed.error.issues[0].message, 400, requestId);

  const updated = await db.user.update({
    where: { id: currentUser.id },
    data: { colorTheme: parsed.data.colorTheme, fontTheme: parsed.data.fontTheme },
    select: { colorTheme: true, fontTheme: true },
  });
  return NextResponse.json({ success: true, ...updated });
});
