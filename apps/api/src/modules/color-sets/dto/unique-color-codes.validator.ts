import type { ValidationOptions } from 'class-validator';
import { registerDecorator } from 'class-validator';

import type { ColorSetColor } from '@hobbygrid/types';

/** The first code used twice in a set (ignoring case), or null. */
export function duplicateColorCode(colors: readonly Partial<ColorSetColor>[]): string | null {
  const seen = new Set<string>();
  for (const { code } of colors) {
    if (typeof code !== 'string' || !code.trim()) continue;
    const key = code.trim().toLowerCase();
    if (seen.has(key)) return code.trim();
    seen.add(key);
  }
  return null;
}

/** Codes are optional, but two colours in one set can't share one. */
export function UniqueColorCodes(options?: ValidationOptions): PropertyDecorator {
  return (target, propertyName) =>
    registerDecorator({
      name: 'uniqueColorCodes',
      target: target.constructor,
      propertyName: propertyName as string,
      options: {
        message: ({ value }) =>
          `Each code can be used only once in a set ("${duplicateColorCode(value as ColorSetColor[])}" is used twice)`,
        ...options,
      },
      validator: {
        validate: (value: unknown) =>
          !Array.isArray(value) || duplicateColorCode(value as ColorSetColor[]) === null,
      },
    });
}
