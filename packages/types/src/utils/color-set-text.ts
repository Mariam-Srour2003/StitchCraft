import type { ColorSetColor } from '../models/color-set.model';
import {
  MAX_COLOR_CODE_LENGTH,
  MAX_COLOR_NAME_LENGTH,
  MAX_COLOR_SET_COLORS,
} from '../models/color-set.model';
import { toCsv } from './csv';

/** A line of pasted text or CSV that couldn't be read as a colour. */
export interface ColorSetLineError {
  /** 1-based, as a text editor counts. */
  line: number;
  text: string;
  message: string;
}

export interface ParsedColorSetText {
  colors: ColorSetColor[];
  errors: ColorSetLineError[];
}

/**
 * "#RRGGBB" in upper case from "#rrggbb", "rrggbb" or "#rgb" (the short
 * form needs its "#", or names like "Bee" would read as colours); null for
 * anything else.
 */
export function normalizeHex(value: string): string | null {
  const match = /^(?:#?([0-9a-f]{6})|#([0-9a-f]{3}))$/i.exec(value.trim());
  if (!match) return null;
  const digits =
    match[1] ??
    match[2]
      .split('')
      .map((d) => d + d)
      .join('');
  return `#${digits.toUpperCase()}`;
}

/**
 * Reads a colour list someone pasted or exported from a spreadsheet. Each
 * non-blank line is one colour, in one of three shapes:
 *
 *   code,name,hex      H01,White,#F1F1F1
 *   name,hex           Sky blue,#87CEEB
 *   hex                #87CEEB      (named after its hex)
 *
 * Fields may be separated by commas, semicolons or tabs (a spreadsheet
 * copy), and quoted CSV-style. A header line naming a "hex" column is
 * skipped. Lines that can't be read are reported with their line number
 * rather than failing the whole import, so the person can fix just those.
 */
export function parseColorSetText(text: string): ParsedColorSetText {
  const colors: ColorSetColor[] = [];
  const errors: ColorSetLineError[] = [];
  const codeLines = new Map<string, number>();
  let seenContent = false;

  const lines = text.replace(/^﻿/, '').split(/\r\n|\n|\r/);
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const line = raw.trim();
    const lineNumber = i + 1;
    if (!line) continue;
    const fail = (message: string) => errors.push({ line: lineNumber, text: raw, message });

    const fields = splitFields(line);
    if (!fields) {
      fail('A quote is opened but never closed.');
      seenContent = true;
      continue;
    }
    if (!seenContent && isHeader(fields)) {
      seenContent = true;
      continue;
    }
    seenContent = true;

    const parsed = readColor(fields);
    if ('error' in parsed) {
      fail(parsed.error);
      continue;
    }
    if (parsed.color.code !== undefined) {
      const key = parsed.color.code.toLowerCase();
      const earlier = codeLines.get(key);
      if (earlier !== undefined) {
        fail(`Code "${parsed.color.code}" is already used on line ${earlier}.`);
        continue;
      }
      codeLines.set(key, lineNumber);
    }
    if (colors.length >= MAX_COLOR_SET_COLORS) {
      fail(
        `A set holds at most ${MAX_COLOR_SET_COLORS} colours; this line and any after it were left out.`,
      );
      break;
    }
    colors.push(parsed.color);
  }
  return { colors, errors };
}

/** A set as CSV (`code,name,hex` with a header), which parseColorSetText reads back. */
export function colorSetToCsv(colors: readonly ColorSetColor[]): string {
  return toCsv([['code', 'name', 'hex'], ...colors.map((c) => [c.code ?? '', c.name, c.hex])]);
}

function readColor(fields: string[]): { color: ColorSetColor } | { error: string } {
  if (fields.length === 1) {
    const hex = normalizeHex(fields[0]);
    if (hex) return { color: { name: hex, hex } };
    // "Sky blue #87CEEB" - a name and a hex separated by spaces.
    const spaced = /^(.*\S)\s+(#?[0-9a-f]{6}|#[0-9a-f]{3})$/i.exec(fields[0]);
    if (spaced) return named(undefined, spaced[1], spaced[2]);
    return { error: 'Expected a colour such as "#87CEEB", "name,#87CEEB" or "code,name,#87CEEB".' };
  }
  if (fields.length === 2) return named(undefined, fields[0], fields[1]);
  if (fields.length === 3) return named(fields[0], fields[1], fields[2]);
  return { error: `Expected at most 3 fields (code,name,hex) but found ${fields.length}.` };
}

function named(
  rawCode: string | undefined,
  rawName: string,
  rawHex: string,
): { color: ColorSetColor } | { error: string } {
  const hex = normalizeHex(rawHex);
  if (!hex) return { error: `"${rawHex.trim()}" is not a hex colour such as #87CEEB.` };
  const name = rawName.trim();
  if (!name) return { error: 'The colour has no name.' };
  if (name.length > MAX_COLOR_NAME_LENGTH) {
    return { error: `The name is longer than ${MAX_COLOR_NAME_LENGTH} characters.` };
  }
  const code = rawCode?.trim() || undefined;
  if (code && code.length > MAX_COLOR_CODE_LENGTH) {
    return { error: `The code is longer than ${MAX_COLOR_CODE_LENGTH} characters.` };
  }
  return { color: code ? { code, name, hex } : { name, hex } };
}

/** A first line like "code,name,hex" or "Name;Hex" - no colour in it, and a column called hex. */
function isHeader(fields: string[]): boolean {
  return (
    fields.some((f) => /^(hex|colou?r|rgb)$/i.test(f.trim())) &&
    !fields.some((f) => normalizeHex(f) !== null)
  );
}

/**
 * Splits one line into fields: tab-separated if it has tabs, otherwise
 * comma- or semicolon-separated, with "double quotes" around fields that
 * contain the separator (and "" for a quote inside). Null when a quote is
 * never closed.
 */
function splitFields(line: string): string[] | null {
  const bare = unquoted(line);
  const separator = line.includes('\t')
    ? '\t'
    : bare.includes(';') && !bare.includes(',')
      ? ';'
      : ',';
  const fields = splitQuoted(line, separator);
  // Spreadsheets often export trailing empty columns ("Red,#FF0000,,").
  while (fields && fields.length > 1 && fields[fields.length - 1] === '') fields.pop();
  return fields;
}

/** The line with quoted parts removed, to find which separator it uses. */
function unquoted(line: string): string {
  return line.replace(/"[^"]*"/g, '');
}

function splitQuoted(line: string, separator: string): string[] | null {
  const fields: string[] = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"' && field.trim() === '') {
      field = '';
      inQuotes = true;
    } else if (ch === separator) {
      fields.push(field.trim());
      field = '';
    } else {
      field += ch;
    }
  }
  if (inQuotes) return null;
  fields.push(field.trim());
  return fields;
}
