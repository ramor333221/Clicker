import { Injectable, NotFoundException } from '@nestjs/common';
import { formatPhone } from './format-phone';
import { PrismaService } from '../prisma/prisma.service';
import { PhoneCrypto } from './phone-crypto';
import { RecordingNotFound, YemotFiles } from './yemot-files';

export interface CallerRow {
  id: string;
  /** The name the host typed, or null. */
  displayName: string | null;
  /** Formatted number, for the host's eyes only. */
  phone: string | null;
  hasRecording: boolean;
  /** The number is on the blocklist: its calls are refused. */
  blocked: boolean;
  registeredAt: Date | null;
  games: number;
  lastPlayedAt: Date | null;
}

/**
 * Callers as one host sees them: everyone who joined one of the host's games. The host can name
 * them, play their recorded name, and delete them on request.
 */
@Injectable()
export class CallersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly phones: PhoneCrypto,
    private readonly files: YemotFiles,
  ) {}

  async list(hostId: string): Promise<CallerRow[]> {
    const rows = await this.prisma.participant.findMany({
      where: {
        isGuest: false,
        forgottenAt: null,
        sessions: { some: { session: { quiz: { hostId } } } },
      },
      include: {
        sessions: {
          where: { session: { quiz: { hostId } } },
          select: { joinedAt: true },
          orderBy: { joinedAt: 'desc' },
        },
      },
      take: 2000,
    });
    const hashes = rows.map((p) => p.phoneHash).filter((h): h is string => h !== null);
    const blocked = new Set(
      (
        await this.prisma.blockedNumber.findMany({
          where: { phoneHash: { in: hashes } },
          select: { phoneHash: true },
        })
      ).map((b) => b.phoneHash),
    );
    return rows
      .map((p) => ({
        id: p.id,
        displayName: p.displayName,
        phone: this.phone(p.phoneEnc),
        hasRecording: p.nameAudioPath !== null,
        blocked: p.phoneHash !== null && blocked.has(p.phoneHash),
        registeredAt: p.registeredAt,
        games: p.sessions.length,
        lastPlayedAt: p.sessions[0]?.joinedAt ?? null,
      }))
      .sort((a, b) => (b.lastPlayedAt?.getTime() ?? 0) - (a.lastPlayedAt?.getTime() ?? 0));
  }

  async rename(hostId: string, id: string, displayName: string | null): Promise<CallerRow> {
    await this.mine(hostId, id);
    await this.prisma.$transaction([
      this.prisma.participant.update({ where: { id }, data: { displayName } }),
      this.prisma.domainEvent.create({
        data: { type: 'PARTICIPANT_RENAMED', payload: { hostId, participantId: id } },
      }),
    ]);
    const row = (await this.list(hostId)).find((r) => r.id === id);
    if (!row) throw new NotFoundException('Caller not found');
    return row;
  }

  /**
   * Deletes a caller on request: number, name and recording go; their answers stay, so past
   * results and other callers' ranks do not change. A later call from the same number starts
   * over as a new caller.
   */
  async forget(hostId: string, id: string): Promise<void> {
    const p = await this.mine(hostId, id);
    await this.prisma.$transaction([
      this.prisma.participant.update({
        where: { id },
        data: {
          phoneHash: null,
          phoneEnc: null,
          displayName: null,
          nameAudioPath: null,
          forgottenAt: new Date(),
        },
      }),
      this.prisma.domainEvent.create({
        data: { type: 'PARTICIPANT_FORGOTTEN', payload: { hostId, participantId: id } },
      }),
    ]);
    if (p.nameAudioPath) await this.files.remove(p.nameAudioPath);
  }

  /** Blocks the caller's number: new calls from it hear "goodbye" and are hung up. */
  async block(hostId: string, id: string, note: string | undefined): Promise<void> {
    const p = await this.mine(hostId, id);
    if (!p.phoneHash || !p.phoneEnc) throw new NotFoundException('This caller has no number');
    await this.prisma.$transaction([
      this.prisma.blockedNumber.upsert({
        where: { phoneHash: p.phoneHash },
        update: { note: note ?? null },
        create: { phoneHash: p.phoneHash, phoneEnc: p.phoneEnc, note: note ?? null },
      }),
      this.prisma.domainEvent.create({
        data: { type: 'NUMBER_BLOCKED', payload: { hostId, participantId: id } },
      }),
    ]);
  }

  async unblock(hostId: string, id: string): Promise<void> {
    const p = await this.mine(hostId, id);
    if (!p.phoneHash) return;
    await this.prisma.$transaction([
      this.prisma.blockedNumber.deleteMany({ where: { phoneHash: p.phoneHash } }),
      this.prisma.domainEvent.create({
        data: { type: 'NUMBER_UNBLOCKED', payload: { hostId, participantId: id } },
      }),
    ]);
  }

  /** The caller's recorded name, as WAV audio. */
  async nameAudio(hostId: string, id: string): Promise<Buffer> {
    const p = await this.mine(hostId, id);
    if (!p.nameAudioPath) throw new NotFoundException('This caller has no recorded name');
    try {
      return await this.files.download(p.nameAudioPath);
    } catch (e) {
      if (e instanceof RecordingNotFound) throw new NotFoundException('Recording not found');
      throw e;
    }
  }

  /** A caller this host may see: one who joined at least one of the host's games. */
  private async mine(hostId: string, id: string) {
    const p = await this.prisma.participant.findFirst({
      where: {
        id,
        isGuest: false,
        forgottenAt: null,
        sessions: { some: { session: { quiz: { hostId } } } },
      },
    });
    if (!p) throw new NotFoundException('Caller not found');
    return p;
  }

  private phone(enc: string | null): string | null {
    if (!enc) return null;
    try {
      return formatPhone(this.phones.decrypt(enc));
    } catch {
      return null;
    }
  }
}
