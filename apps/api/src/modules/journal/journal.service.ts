import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import sharp from 'sharp';

import { JOURNAL_LIMITS, JournalEntry, ProjectJournal } from '@hobbygrid/types';

import { PrismaService } from '../../prisma/prisma.service';
import { STORAGE_ADAPTER, StorageAdapter } from '../storage/storage-adapter';
import { journalPhotoKey } from '../storage/storage-keys';
import { CreateJournalEntryDto } from './dto/create-journal-entry.dto';

interface JournalRow {
  id: string;
  projectId: string;
  workedOn: Date;
  note: string;
  minutes: number | null;
  photoKey: string | null;
  createdAt: Date;
}

export interface UploadedPhoto {
  buffer: Buffer;
  mimetype: string;
}

/** Browsers send iPhone photos as JPEG when picked through a file input. */
export const JOURNAL_PHOTO_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

/**
 * Project journals: notes, time spent and progress photos.
 *
 * Photos are re-encoded before they are stored: turned upright, shrunk to
 * at most 1600 px and saved as JPEG. Re-encoding drops the camera's
 * metadata, so a phone photo's GPS position never ends up stored.
 */
@Injectable()
export class JournalService {
  private readonly logger = new Logger(JournalService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(STORAGE_ADAPTER) private readonly storage: StorageAdapter,
  ) {}

  async list(userId: string, projectId: string): Promise<ProjectJournal> {
    await this.assertOwner(userId, projectId);
    const rows: JournalRow[] = await this.prisma.journalEntry.findMany({
      where: { projectId },
      orderBy: [{ workedOn: 'desc' }, { createdAt: 'desc' }],
    });
    return {
      entries: rows.map((row) => this.toDto(row)),
      totalMinutes: rows.reduce((sum, row) => sum + (row.minutes ?? 0), 0),
    };
  }

  async create(
    userId: string,
    projectId: string,
    dto: CreateJournalEntryDto,
    photo?: UploadedPhoto,
  ): Promise<JournalEntry> {
    await this.assertOwner(userId, projectId);
    const note = dto.note ?? '';
    if (!note && dto.minutes === undefined && !photo) {
      throw new BadRequestException('Add a note, the time spent or a photo');
    }
    const count = await this.prisma.journalEntry.count({ where: { projectId } });
    if (count >= JOURNAL_LIMITS.entriesPerProject) {
      throw new BadRequestException(
        `A project journal holds at most ${JOURNAL_LIMITS.entriesPerProject} entries`,
      );
    }
    const jpeg = photo ? await this.preparePhoto(photo) : null;

    const row: JournalRow = await this.prisma.journalEntry.create({
      data: {
        projectId,
        note,
        minutes: dto.minutes ?? null,
        ...(dto.workedOn ? { workedOn: new Date(dto.workedOn) } : {}),
      },
    });
    if (!jpeg) return this.toDto(row);

    const key = journalPhotoKey(projectId, row.id);
    try {
      await this.storage.put(key, jpeg, 'image/jpeg');
    } catch (err) {
      // The entry was asked for with its photo: don't keep it half made.
      await this.prisma.journalEntry.delete({ where: { id: row.id } });
      throw err;
    }
    const saved: JournalRow = await this.prisma.journalEntry.update({
      where: { id: row.id },
      data: { photoKey: key },
    });
    return this.toDto(saved);
  }

  async remove(userId: string, projectId: string, entryId: string): Promise<void> {
    await this.assertOwner(userId, projectId);
    const row: JournalRow | null = await this.prisma.journalEntry.findUnique({
      where: { id: entryId },
    });
    if (!row || row.projectId !== projectId) throw new NotFoundException('Journal entry not found');
    await this.prisma.journalEntry.delete({ where: { id: entryId } });
    if (row.photoKey) {
      // The row is gone; a file left behind is swept by the orphan cleanup.
      await this.storage.delete(row.photoKey).catch((err: unknown) => {
        this.logger.warn(`Could not delete journal photo ${row.photoKey}: ${String(err)}`);
      });
    }
  }

  /** Upright, at most 1600 px, JPEG, metadata dropped. */
  private async preparePhoto(photo: UploadedPhoto): Promise<Buffer> {
    if (!JOURNAL_PHOTO_TYPES.includes(photo.mimetype)) {
      throw new BadRequestException(`Unsupported image type: ${photo.mimetype}`);
    }
    try {
      return await sharp(photo.buffer, { failOn: 'error' })
        .rotate()
        .resize(JOURNAL_LIMITS.photoMaxSide, JOURNAL_LIMITS.photoMaxSide, {
          fit: 'inside',
          withoutEnlargement: true,
        })
        .jpeg({ quality: 82, mozjpeg: true })
        .toBuffer();
    } catch {
      throw new BadRequestException('That photo could not be read');
    }
  }

  private toDto(row: JournalRow): JournalEntry {
    return {
      id: row.id,
      projectId: row.projectId,
      workedOn: row.workedOn.toISOString(),
      note: row.note,
      minutes: row.minutes,
      photoUrl: row.photoKey ? this.storage.signUrl(row.photoKey).url : null,
      createdAt: row.createdAt.toISOString(),
    };
  }

  private async assertOwner(userId: string, projectId: string): Promise<void> {
    const project: { userId: string } | null = await this.prisma.project.findUnique({
      where: { id: projectId },
      select: { userId: true },
    });
    if (!project) throw new NotFoundException('Project not found');
    if (project.userId !== userId) {
      throw new ForbiddenException('You do not have access to this project');
    }
  }
}
