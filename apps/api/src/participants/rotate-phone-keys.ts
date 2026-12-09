import type { PrismaClient } from '@prisma/client';
import type { PhoneCrypto } from './phone-crypto';

/**
 * Re-hashes and re-encrypts every stored phone number with new keys, in one transaction: callers
 * and blocked numbers. Wrong-PIN records hold only a hash and live a day, so they are cleared.
 * A wrong current key fails decryption and nothing is saved.
 */
export async function rotatePhoneKeys(
  prisma: PrismaClient,
  oldKeys: PhoneCrypto,
  newKeys: PhoneCrypto,
): Promise<{ participants: number; blocked: number }> {
  return prisma.$transaction(
    async (db) => {
      const people = await db.participant.findMany({
        where: { phoneEnc: { not: null } },
        select: { id: true, phoneEnc: true },
      });
      for (const p of people) {
        const phone = oldKeys.decrypt(p.phoneEnc!);
        await db.participant.update({
          where: { id: p.id },
          data: { phoneHash: newKeys.hash(phone), phoneEnc: newKeys.encrypt(phone) },
        });
      }

      const blocked = await db.blockedNumber.findMany();
      await db.blockedNumber.deleteMany();
      for (const b of blocked) {
        const phone = oldKeys.decrypt(b.phoneEnc);
        await db.blockedNumber.create({
          data: {
            phoneHash: newKeys.hash(phone),
            phoneEnc: newKeys.encrypt(phone),
            note: b.note,
            createdAt: b.createdAt,
          },
        });
      }

      await db.pinFailure.deleteMany();
      const counts = { participants: people.length, blocked: blocked.length };
      await db.domainEvent.create({ data: { type: 'PHONE_KEYS_ROTATED', payload: counts } });
      return counts;
    },
    { timeout: 10 * 60_000 },
  );
}
