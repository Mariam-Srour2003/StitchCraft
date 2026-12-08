import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

import { Project } from '@hobbygrid/types';

import { PrismaService } from '../../prisma/prisma.service';
import { StoredFilesService } from '../storage/stored-files.service';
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
    await this.storedFiles.remove(files);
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
