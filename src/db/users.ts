import { eq } from 'drizzle-orm';
import { db } from './index.ts';
import { users } from './schema.ts';
import type { ExperienceLevel, User, UserPreferences } from '../../server/types.ts';

export const DEFAULT_USER_PREFERENCES: UserPreferences = {
  theme: 'dark',
  autoSpeak: true,
  ttsMuted: false,
  defaultCameraMode: true,
};

export function mapUserRow(row: typeof users.$inferSelect): User {
  let prefs: UserPreferences = { ...DEFAULT_USER_PREFERENCES };
  if (row.preferencesJson) {
    try {
      const parsed = JSON.parse(row.preferencesJson);
      prefs = { ...DEFAULT_USER_PREFERENCES, ...parsed };
    } catch {
      // fallback to defaults
    }
  }
  return {
    id: row.id,
    email: row.email,
    fullName: row.fullName,
    roleTitle: row.roleTitle || null,
    experienceLevel: (row.experienceLevel as ExperienceLevel) || null,
    bio: row.bio || null,
    preferences: prefs,
    authProvider: row.authProvider === 'google' ? 'google' : 'password',
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export async function getOrCreateFirebaseUser(
  uid: string,
  email: string,
  displayName?: string | null
): Promise<User> {
  const normalizedEmail = email.trim().toLowerCase();
  const safeName =
    displayName && displayName.trim().length >= 2
      ? displayName.trim().slice(0, 100)
      : normalizedEmail.split('@')[0] || 'Intervex Candidate';
  const now = new Date().toISOString();

  try {
    // Check if an account already exists with this email (e.g., created previously via email/password)
    const existingByEmail = await db
      .select()
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    if (existingByEmail.length > 0) {
      const existing = existingByEmail[0];
      if (existing.uid !== uid) {
        const updated = await db
          .update(users)
          .set({
            uid,
            emailVerified: true,
            updatedAt: now,
          })
          .where(eq(users.id, existing.id))
          .returning();
        return mapUserRow(updated[0]);
      }
      return mapUserRow(existing);
    }

    // Upsert by Firebase UID safely under concurrent requests
    const result = await db
      .insert(users)
      .values({
        id: uid,
        uid,
        email: normalizedEmail,
        passwordHash: '',
        authProvider: 'google',
        fullName: safeName,
        roleTitle: null,
        experienceLevel: null,
        bio: null,
        preferencesJson: JSON.stringify(DEFAULT_USER_PREFERENCES),
        emailVerified: true,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: normalizedEmail,
          emailVerified: true,
          updatedAt: now,
        },
      })
      .returning();

    return mapUserRow(result[0]);
  } catch (error) {
    console.error('Database query failed during Firebase user sync:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}
