import { Prisma } from '../../generated/prisma/client';

// Thrown inside the transaction to roll back a dry run.
export class DryRunRollback extends Error {}

export async function snapshotUsers(tx: Prisma.TransactionClient) {
  const users = await tx.user.findMany({
    orderBy: { id: 'asc' },
    include: {
      roles: {
        select: { roleId: true, assignedAt: true },
        orderBy: { roleId: 'asc' },
      },
    },
  });

  return new Map(users.map((user) => [user.id, JSON.stringify(user)]));
}

// Every user present before the seed must be byte-for-byte unchanged.
export function assertUsersUnchanged(
  before: Map<string, string>,
  after: Map<string, string>,
) {
  for (const [id, snapshot] of before) {
    if (after.get(id) !== snapshot) {
      throw new Error(`User ${id} changed during seeding; rolled back`);
    }
  }
}

// Each asset's entries must link: the first has no previous hash and every
// later one points at the entry before it. Hashes cannot be recomputed from
// stored rows, because JSONB does not keep the payload's key order.
export async function assertAuditChainsLinked(tx: Prisma.TransactionClient) {
  const logs = await tx.auditLog.findMany({
    orderBy: [{ assetId: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
    select: { assetId: true, hash: true, previousHash: true },
  });

  let previous: (typeof logs)[number] | undefined;

  for (const log of logs) {
    const expected =
      previous && previous.assetId === log.assetId ? previous.hash : null;

    if (log.previousHash !== expected) {
      throw new Error(`Audit chain for asset ${log.assetId} is not linked`);
    }

    previous = log;
  }
}
