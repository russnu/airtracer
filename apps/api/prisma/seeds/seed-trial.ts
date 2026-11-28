import { appendFileSync, writeFileSync } from 'fs';
import { createHmac } from 'crypto';
import { join } from 'path';

import { PrismaClient } from '../../generated/prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';

import { buildPassportUrl } from '../../src/qr/utils/qr.util';

import { assertTargetAllowed, describeTarget } from './guard';
import { resetSampleData } from './reset.seed';
import { seedRoles } from './roles.seed';
import { seedSampleData } from './sample-data.seed';
import {
  assertAuditChainsLinked,
  assertUsersUnchanged,
  DryRunRollback,
  snapshotUsers,
} from './seed-checks';
import {
  buildTrialAsset,
  TRIAL_USERS,
  trialUnits,
  VISIT_1_DATE,
  VISIT_2_DATE,
} from './trial-data';
import {
  readTrialPhoto,
  trialPhotoKey,
  trialPhotoSample,
  uploadTrialPhotos,
} from './trial-photo';
import {
  deactivateRetiredUsers,
  readTrialPasswords,
  seedTrialUsers,
} from './trial-users.seed';

// Seeds the practical-trial data: one account and one unit per participant
// (plus a pilot pair), each unit with the same two-visit history. Technician
// units belong to the researchers' account; each owner owns their own unit.
// Like the demo seed, it first deletes ALL assets, QR codes, service records,
// photos and audit logs. Existing users are never changed.
//
//   --dry-run       check everything and roll back; uploads nothing
//   --allow-remote  permit a database host other than localhost

const args = new Set(process.argv.slice(2));
const dryRun = args.has('--dry-run');
const allowRemote = args.has('--allow-remote');

function requireEnv(name: string, minLength = 1): string {
  const value = process.env[name];

  if (!value || value.length < minLength) {
    throw new Error(
      minLength > 1
        ? `${name} must be set to at least ${minLength} characters`
        : `${name} must be set`,
    );
  }

  return value;
}

const connectionString = requireEnv('DATABASE_URL');
const qrBaseUrl = requireEnv('QR_BASE_URL');
// Tokens are derived from the serial with this secret: re-seeding keeps
// the printed labels working, and nobody can work out a token from a serial.
const qrSecret = requireEnv('TRIAL_QR_SECRET', 32);
const passwords = readTrialPasswords();
const photo = readTrialPhoto();

const target = describeTarget(connectionString);

console.log(
  `🌱 Seeding the trial data into "${target.database}" on ${target.host}` +
    (dryRun ? ' (dry run: changes will be rolled back)' : '') +
    '\n',
);

assertTargetAllowed(target, allowRemote);

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString }),
});

function qrTokenFor(serialNumber: string) {
  const digest = createHmac('sha256', qrSecret)
    .update(serialNumber)
    .digest('base64url');

  return `ATR_${digest}`;
}

async function main() {
  const units = trialUnits();
  const trialKeys = new Set(
    units.map((u) => trialPhotoKey(u.serialNumber, photo)),
  );
  let orphanedStorageKeys: string[] = [];

  if (dryRun) {
    console.log(
      `- Dry run: the photo would be uploaded for ${units.length} units`,
    );
  } else {
    await uploadTrialPhotos(
      units.map((unit) => unit.serialNumber),
      photo,
    );
  }

  try {
    await prisma.$transaction(
      async (tx) => {
        // Before the snapshot: this is the only change allowed to existing users.
        await deactivateRetiredUsers(tx);
        const usersBefore = await snapshotUsers(tx);

        const reset = await resetSampleData(tx);
        // Trial photo files are overwritten in place, so they are not orphans.
        orphanedStorageKeys = reset.orphanedStorageKeys.filter(
          (key) => !trialKeys.has(key),
        );
        console.log(
          `✓ Removed ${reset.assets} assets, ${reset.qrCodes} QR codes, ` +
            `${reset.serviceRecords} service records, ${reset.servicePhotos} photos, ` +
            `${reset.auditLogs} audit logs`,
        );

        await seedRoles(tx);
        const ids = await seedTrialUsers(tx, passwords);

        const technicianIds = {
          anaCruz: ids.anaCruz,
          markReyes: ids.markReyes,
        };

        const ownerKeys = [...new Set(units.map((unit) => unit.ownerKey))];

        for (const ownerKey of ownerKeys) {
          await seedSampleData(
            tx,
            {
              ownerId: ids[ownerKey],
              technicianId: ids.anaCruz,
              technicianIds,
            },
            units
              .filter((unit) => unit.ownerKey === ownerKey)
              .map((unit) =>
                buildTrialAsset(
                  unit,
                  qrTokenFor(unit.serialNumber),
                  trialPhotoSample(unit.serialNumber, photo),
                ),
              ),
          );
        }

        const usersAfter = await snapshotUsers(tx);
        assertUsersUnchanged(usersBefore, usersAfter);
        await assertAuditChainsLinked(tx);

        if (dryRun) {
          throw new DryRunRollback();
        }
      },
      { maxWait: 10_000, timeout: 120_000 },
    );
  } catch (error) {
    if (error instanceof DryRunRollback) {
      console.log('\n↩ Dry run complete; all changes rolled back.');
      return;
    }

    throw error;
  }

  if (orphanedStorageKeys.length > 0) {
    const file = join(__dirname, '.orphaned-storage-keys.txt');

    appendFileSync(
      file,
      `# ${new Date().toISOString()} ${target.database}@${target.host}\n` +
        orphanedStorageKeys.join('\n') +
        '\n',
    );

    console.log(
      `! ${orphanedStorageKeys.length} photo files are no longer referenced. ` +
        `Their keys in the "service-photos" bucket are listed in ${file}`,
    );
  }

  // One row per session: the researchers' master sheet for the session log
  // and for printing each participant's task sheets with their unit's QR code.
  // No passwords: those stay in .env.trial.
  const rows = units.map((unit) => ({
    code: unit.code,
    role: unit.role,
    use: unit.use,
    account: TRIAL_USERS[unit.accountKey].email,
    serial: unit.serialNumber,
    o5Serial: unit.o5Serial ?? '',
    passportUrl: buildPassportUrl(qrBaseUrl, qrTokenFor(unit.serialNumber)),
  }));

  const csv = join(__dirname, 'trial-units.csv');
  writeFileSync(
    csv,
    'Code,Role,Use,Account,Assigned unit,O5 serial,Passport URL\n' +
      rows
        .map((r) =>
          [
            r.code,
            r.role,
            r.use,
            r.account,
            r.serial,
            r.o5Serial,
            r.passportUrl,
          ].join(','),
        )
        .join('\n') +
      '\n',
  );

  console.log(
    `\nVisit dates on the task sheets: ${VISIT_1_DATE} and ${VISIT_2_DATE}`,
  );
  console.log('\nAccounts:');
  for (const user of Object.values(TRIAL_USERS)) {
    console.log(`  ${user.email.padEnd(34)} ${user.purpose}`);
  }
  console.log(`\nSessions (also saved to ${csv}):`);
  for (const row of rows) {
    console.log(
      `  ${row.code}  ${row.use.padEnd(11)} ${row.account.padEnd(20)} ` +
        `${row.serial}  ${row.passportUrl}`,
    );
  }

  console.log('\n✅ Trial seed completed successfully.');
}

main()
  .catch((error) => {
    console.error('Trial seed failed:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
