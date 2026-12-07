import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { colorSetCatalogue, craftProfile, rgbToHex } from '@hobbygrid/color';
import {
  ColorSet,
  ColorSetColor,
  ColorSetLineError,
  colorSetToCsv,
  DmcColor,
  isDmcColor,
  MAX_COLOR_CODE_LENGTH,
  MAX_COLOR_NAME_LENGTH,
  MAX_COLOR_SET_COLORS,
  MAX_COLOR_SET_NAME_LENGTH,
  PaletteEntry,
  parseColorSetText,
  PatternType,
} from '@hobbygrid/types';

import { PrismaService } from '../../prisma/prisma.service';
import { toColorSetDto } from './color-sets.mapper';
import { ColorSetFromPatternDto } from './dto/color-set-from-pattern.dto';
import { CreateColorSetDto } from './dto/create-color-set.dto';
import { ImportColorSetDto } from './dto/import-color-set.dto';
import { UpdateColorSetDto } from './dto/update-color-set.dto';

export interface ColorSetImportResult {
  colorSet: ColorSet;
  /** Lines left out because they couldn't be read (only with skipInvalidLines). */
  skipped: ColorSetLineError[];
}

@Injectable()
export class ColorSetsService {
  constructor(private readonly prisma: PrismaService) {}

  async findAllForUser(userId: string): Promise<ColorSet[]> {
    const sets = await this.prisma.colorSet.findMany({
      where: { userId },
      orderBy: { updatedAt: 'desc' },
    });
    return sets.map(toColorSetDto);
  }

  async findOne(userId: string, id: string): Promise<ColorSet> {
    return toColorSetDto(await this.getOwned(userId, id));
  }

  async create(userId: string, dto: CreateColorSetDto): Promise<ColorSet> {
    const set = await this.prisma.colorSet.create({
      data: {
        userId,
        name: dto.name,
        craftHint: dto.craftHint ?? null,
        colors: cleanColors(dto.colors) as unknown as object[],
      },
    });
    return toColorSetDto(set);
  }

  async update(userId: string, id: string, dto: UpdateColorSetDto): Promise<ColorSet> {
    await this.getOwned(userId, id);
    const set = await this.prisma.colorSet.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name } : {}),
        ...(dto.craftHint !== undefined ? { craftHint: dto.craftHint } : {}),
        ...(dto.colors !== undefined
          ? { colors: cleanColors(dto.colors) as unknown as object[] }
          : {}),
      },
    });
    return toColorSetDto(set);
  }

  async remove(userId: string, id: string): Promise<void> {
    await this.getOwned(userId, id);
    await this.prisma.colorSet.delete({ where: { id } });
  }

  /**
   * A set from pasted text or an uploaded CSV. Unreadable lines are refused
   * with their line numbers, or - with skipInvalidLines - left out and
   * reported back.
   */
  async importText(
    userId: string,
    dto: ImportColorSetDto,
    fileText?: string,
  ): Promise<ColorSetImportResult> {
    const text = fileText ?? dto.text;
    if (text === undefined || !text.trim()) {
      throw new BadRequestException('Paste some colours or choose a CSV file');
    }
    const { colors, errors } = parseColorSetText(text);
    if (errors.length > 0 && !dto.skipInvalidLines) {
      throw new BadRequestException({
        message: `${errors.length} line${errors.length === 1 ? '' : 's'} could not be read`,
        errors,
      });
    }
    if (colors.length === 0) {
      throw new BadRequestException({ message: 'No colours were found', errors });
    }
    const colorSet = await this.create(userId, {
      name: dto.name,
      craftHint: dto.craftHint,
      colors,
    });
    return { colorSet, skipped: errors };
  }

  /** A set of the colours an existing pattern uses ("colours used in this pattern"). */
  async fromPattern(userId: string, dto: ColorSetFromPatternDto): Promise<ColorSet> {
    const pattern = await this.prisma.pattern.findUnique({
      where: { id: dto.patternId },
      include: { project: true },
    });
    if (!pattern) throw new NotFoundException('Pattern not found');
    if (pattern.project.userId !== userId) {
      throw new ForbiddenException('You do not have access to this pattern');
    }
    const colors = colorsFromPalette(pattern.palette as unknown as PaletteEntry[]);
    if (colors.length === 0) throw new BadRequestException('That pattern has no colours yet');
    return this.create(userId, {
      name: dto.name ?? `Colours from ${pattern.name}`.slice(0, MAX_COLOR_SET_NAME_LENGTH),
      craftHint: pattern.type,
      colors,
    });
  }

  /** The set as CSV (`code,name,hex`), which import reads back. */
  async exportCsv(userId: string, id: string): Promise<{ name: string; csv: string }> {
    const set = toColorSetDto(await this.getOwned(userId, id));
    return { name: set.name, csv: colorSetToCsv(set.colors) };
  }

  /**
   * The set's colours, ready to match against (Lab worked out here), for a
   * conversion or the advisor. Only the owner may convert with a set, and
   * only for a craft whose profile allows its own colours.
   */
  async resolveForConversion(
    userId: string,
    id: string,
    targetType: PatternType,
  ): Promise<DmcColor[]> {
    if (!craftProfile(targetType).allowsCustomColors) {
      throw new BadRequestException(
        `${craftProfile(targetType).label} can't be converted with your own colours`,
      );
    }
    const set = toColorSetDto(await this.getOwned(userId, id));
    return colorSetCatalogue(set);
  }

  /** Loads a set and throws unless it belongs to `userId`, so ownership checks can't be forgotten. */
  private async getOwned(userId: string, id: string) {
    const set = await this.prisma.colorSet.findUnique({ where: { id } });
    if (!set) throw new NotFoundException('Colour set not found');
    if (set.userId !== userId) {
      throw new ForbiddenException('You do not have access to this colour set');
    }
    return set;
  }
}

/** Stored shape: no empty codes, hex upper case. */
function cleanColors(colors: readonly ColorSetColor[]): ColorSetColor[] {
  return colors.map(({ code, name, hex }) =>
    code ? { code, name, hex: hex.toUpperCase() } : { name, hex: hex.toUpperCase() },
  );
}

/** A pattern's palette as set colours: catalogue colours keep code and name, custom ones their label. */
export function colorsFromPalette(palette: readonly PaletteEntry[]): ColorSetColor[] {
  const colors: ColorSetColor[] = [];
  const codes = new Set<string>();
  const seen = new Set<string>();
  for (const { color } of palette) {
    const hex = (color.hex || rgbToHex(color.rgb)).toUpperCase();
    if (isDmcColor(color)) {
      // DMC threads are named "310 Black" style by code; beads and set colours keep their own.
      const code = color.code?.slice(0, MAX_COLOR_CODE_LENGTH) || undefined;
      const key = `${code ?? ''}|${color.name}|${hex}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const usable = code && !codes.has(code.toLowerCase()) ? code : undefined;
      if (usable) codes.add(usable.toLowerCase());
      const name = (color.name || hex).slice(0, MAX_COLOR_NAME_LENGTH);
      colors.push(usable ? { code: usable, name, hex } : { name, hex });
    } else {
      const name = (color.label?.trim() || hex).slice(0, MAX_COLOR_NAME_LENGTH);
      const key = `|${name}|${hex}`;
      if (seen.has(key)) continue;
      seen.add(key);
      colors.push({ name, hex });
    }
    if (colors.length >= MAX_COLOR_SET_COLORS) break;
  }
  return colors;
}
