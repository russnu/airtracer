import * as argon2 from 'argon2';
import { randomBytes } from 'crypto';

import { Prisma } from '../../generated/prisma/client';

import { RETIRED_EMAILS, TRIAL_USERS } from './trial-data';

const MIN_PASSWORD_LENGTH = 12;

// Reads and checks every password before the database is touched.
export function readTrialPasswords(): Record<string, string> {
  const passwords = {} as Record<string, string>;
  const problems: string[] = [];

  for (const key of Object.keys(TRIAL_USERS)) {
    const { passwordEnv } = TRIAL_USERS[key];

    if (!passwordEnv) {
      passwords[key] = randomBytes(24).toString('base64url');
      continue;
    }

    const value = process.env[passwordEnv];

    if (!value || value.length < MIN_PASSWORD_LENGTH) {
      problems.push(
        `${passwordEnv} must be set to at least ${MIN_PASSWORD_LENGTH} characters`,
      );
      continue;
    }

    passwords[key] = value;
  }

  if (problems.length > 0) {
    throw new Error(problems.join('\n'));
  }

  return passwords;
}

// Create-only, like the demo users: an existing account is left exactly as
// it is, including its password, so a re-seed never changes a login.
export async function seedTrialUsers(
  tx: Prisma.TransactionClient,
  passwords: Record<string, string>,
): Promise<Record<string, string>> {
  const ids = {} as Record<string, string>;
  const kept: string[] = [];

  for (const key of Object.keys(TRIAL_USERS)) {
    const { role: roleName, email, firstName, lastName } = TRIAL_USERS[key];
    const role = await tx.role.findUniqueOrThrow({ where: { name: roleName } });

    const existing = await tx.user.findUnique({
      where: { email },
      include: { roles: true },
    });

    if (existing) {
      if (!existing.roles.some((userRole) => userRole.roleId === role.id)) {
        throw new Error(`${email} exists without the ${roleName} role`);
      }

      ids[key] = existing.id;
      kept.push(email);
      continue;
    }

    const user = await tx.user.create({
      data: {
        email,
        firstName,
        lastName,
        passwordHash: await argon2.hash(passwords[key]),
        isVerified: true,
        isActive: true,
        roles: { create: { roleId: role.id } },
      },
    });

    ids[key] = user.id;
  }

  const total = Object.keys(TRIAL_USERS).length;
  console.log(
    `✓ Trial users ready (${total - kept.length} created, ${kept.length} kept)`,
  );

  if (kept.length > 0) {
    console.log(`  Kept with their existing passwords: ${kept.join(', ')}`);
  }

  return ids;
}

// The remote design's shared accounts had their passwords published in the
// forms. Deactivating them blocks sign-in; nothing else about them changes.
export async function deactivateRetiredUsers(tx: Prisma.TransactionClient) {
  const { count } = await tx.user.updateMany({
    where: { email: { in: RETIRED_EMAILS }, isActive: true },
    data: { isActive: false },
  });

  console.log(`✓ Retired demo accounts deactivated (${count} changed)`);
}
