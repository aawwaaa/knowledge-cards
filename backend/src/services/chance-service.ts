import { getDb } from '../db/connection.js';
import { DrawChanceRow } from '../db/schema.js';

// ---------------------------------------------------------------------------
// Claim
// ---------------------------------------------------------------------------

/**
 * Claim all unclaimed, unconsumed draw chances owned by an identity.
 *
 * Returns the claimed chances (identity + server signature) atomically inside
 * a transaction so concurrent callers cannot claim the same chances twice.
 */
export function claimChances(
  ownerIdentity: string,
): { chances: Array<{ identity: string; serverSignature: string }> } {
  const db = getDb();

  const select = db.prepare(
    `SELECT identity, server_signature
     FROM draw_chances
     WHERE owner_identity = ? AND is_claimed = 0 AND consumed_at IS NULL`,
  );

  const update = db.prepare(
    `UPDATE draw_chances
     SET is_claimed = 1
     WHERE owner_identity = ? AND is_claimed = 0 AND consumed_at IS NULL`,
  );

  const rows = db.transaction(() => {
    const result = select.all(ownerIdentity) as Array<{
      identity: string;
      server_signature: string;
    }>;
    if (result.length > 0) {
      update.run(ownerIdentity);
    }
    return result;
  })();

  return {
    chances: rows.map((r) => ({
      identity: r.identity,
      serverSignature: r.server_signature,
    })),
  };
}

// ---------------------------------------------------------------------------
// Lookup
// ---------------------------------------------------------------------------

/**
 * Find a draw chance by its identity.
 */
export function getChanceByIdentity(identity: string): DrawChanceRow | undefined {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT *
       FROM draw_chances
       WHERE identity = ?`,
    )
    .get(identity) as DrawChanceRow | undefined;
  return row ?? undefined;
}

// ---------------------------------------------------------------------------
// Consume
// ---------------------------------------------------------------------------

/**
 * Delete a draw chance after successful draw.
 */
export function consumeChance(identity: string): void {
  const db = getDb();
  db.prepare(
    `DELETE FROM draw_chances
     WHERE identity = ?`,
  ).run(identity);
}
