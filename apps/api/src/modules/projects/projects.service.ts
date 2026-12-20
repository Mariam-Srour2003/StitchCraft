import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';

import {
  buildBead3dPieces,
  defaultBoardPegs,
  DEFAULT_BEAD_CATALOGUE_ID,
  findBead3dSpecProblem,
  findBeadCatalogue,
  pieceLabel,
  piecePatternContent,
  suggestedBeadColor,
} from '@hobbygrid/color';
import { Bead3dPieceMeta, PatternMeta, Project } from '@hobbygrid/types';

import { PrismaService } from '../../prisma/prisma.service';
import { journalFolder } from '../storage/storage-keys';
import { StoredFilesService } from '../storage/stored-files.service';
import { CreateBead3dProjectDto } from './dto/create-bead-3d-project.dto';
import { CreateProjectDto } from './dto/create-project.dto';
import { UpdateProjectDto } from './dto/update-project.dto';
import { toProjectDto } from './projects.mapper';

@Injectable()
export class ProjectsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storedFiles: StoredFilesService,
  ) {}

  async findAllForUser(userId: string): Promise<Project[]> {
    const projects = await this.prisma.project.findMany({
      where: { userId },
      include: { patterns: true },
      orderBy: { updatedAt: 'desc' },
    });
    return projects.map(toProjectDto);
  }

  async findOne(userId: string, id: string): Promise<Project> {
    const project = await this.getOwned(userId, id);
    return toProjectDto(project);
  }

  async create(userId: string, dto: CreateProjectDto): Promise<Project> {
    const project = await this.prisma.project.create({
      data: { userId, name: dto.name },
      include: { patterns: true },
    });
    return toProjectDto(project);
  }

  /**
   * Creates a project from a 3D template with one fuse-bead pattern per
   * distinct flat piece, named with its quantity ("Wall A (×2)") and filled
   * in one colour - the user's pick for that piece, or the template's
   * suggestion matched to the bead line - so the outline, doorway and slots
   * show in the editor. The template is stored on every piece's meta, so no
   * schema change is needed. Project and patterns are created in one write.
   */
  async createBead3d(userId: string, dto: CreateBead3dProjectDto): Promise<Project> {
    const problem = findBead3dSpecProblem(dto.spec);
    if (problem) throw new BadRequestException(`Invalid 3D template: ${problem}`);
    const catalogue = findBeadCatalogue(dto.beadCatalogueId ?? DEFAULT_BEAD_CATALOGUE_ID);
    if (!catalogue) throw new BadRequestException('Unknown bead line');
    const pieces = buildBead3dPieces(dto.spec);

    const fills = dto.fills ?? {};
    for (const [pieceId, code] of Object.entries(fills)) {
      if (!pieces.some((p) => p.id === pieceId)) {
        throw new BadRequestException(
          `The ${dto.spec.templateId} template has no piece ${pieceId}`,
        );
      }
      if (!catalogue.colors.some((c) => c.code === code)) {
        throw new BadRequestException(`${catalogue.line} has no colour ${String(code)}`);
      }
    }

    const boardPegs = dto.boardPegs ?? defaultBoardPegs(catalogue.beadSizeMm);
    const project = await this.prisma.project.create({
      data: {
        userId,
        name: dto.name,
        patterns: {
          create: pieces.map((piece, order) => {
            const color =
              catalogue.colors.find((c) => c.code === fills[piece.id]) ??
              suggestedBeadColor(piece, catalogue);
            const { palette, grid } = piecePatternContent(piece, color);
            const piece3d: Bead3dPieceMeta = {
              spec: dto.spec,
              pieceId: piece.id,
              quantity: piece.quantity,
              order,
            };
            const meta: PatternMeta = {
              createdFrom: 'blank',
              beadCatalogueId: catalogue.id,
              boardPegs,
              piece3d,
            };
            return {
              name: pieceLabel(piece),
              type: 'fuse_bead' as const,
              width: piece.width,
              height: piece.height,
              palette: palette as unknown as object[],
              grid: grid as unknown as object,
              meta: meta as unknown as object,
            };
          }),
        },
      },
      include: { patterns: true },
    });
    return toProjectDto(project);
  }

  async update(userId: string, id: string, dto: UpdateProjectDto): Promise<Project> {
    await this.getOwned(userId, id);
    const project = await this.prisma.project.update({
      where: { id },
      data: dto,
      include: { patterns: true },
    });
    return toProjectDto(project);
  }

  /**
   * Deletes the project and (by cascade) its patterns, then every pattern's
   * exports and source photo and the project's own photo - photos only if
   * nothing else still uses them. Rows first; storage failures afterwards
   * are logged and never fail the request.
   */
  async remove(userId: string, id: string): Promise<void> {
    const project = await this.getOwned(userId, id);
    const files = await this.storedFiles.filesOf(userId, project.patterns, [
      project.sourceImageRef,
    ]);
    await this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      await tx.project.delete({ where: { id } });
    });
    // Journal entries go with the project (cascade); their photos with this folder.
    await this.storedFiles.remove({ ...files, folders: [...files.folders, journalFolder(id)] });
  }

  /** Loads a project and throws unless it belongs to `userId`, so ownership checks can't be forgotten. */
  private async getOwned(userId: string, id: string) {
    const project = await this.prisma.project.findUnique({
      where: { id },
      include: { patterns: true },
    });
    if (!project) throw new NotFoundException('Project not found');
    if (project.userId !== userId)
      throw new ForbiddenException('You do not have access to this project');
    return project;
  }
}
