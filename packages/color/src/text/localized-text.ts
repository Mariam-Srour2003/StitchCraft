import type { LocalizedText } from '@hobbygrid/types';

/** A template and its values: "About {n} stitches tall." with { n: 18 }. */
export function say(text: string, params?: LocalizedText['params']): LocalizedText {
  return params ? { text, params } : { text };
}

/** The English text: the template with its values filled in (nested templates too). */
export function fillLocalized({ text, params, lowerFirst }: LocalizedText): string {
  const filled = text.replace(/\{(\w+)\}/g, (match, key: string) => {
    const value = params?.[key];
    if (value === undefined) return match;
    return typeof value === 'object' ? fillLocalized(value) : String(value);
  });
  return lowerFirst ? filled.charAt(0).toLowerCase() + filled.slice(1) : filled;
}
