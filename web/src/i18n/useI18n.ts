import en from './en.json';
import mr from './mr.json';
import hi from './hi.json';

export type LanguageCode = 'en' | 'mr' | 'hi';

export const TRANSLATIONS = {
  en,
  mr,
  hi,
} as const;

export type TranslationBundle = typeof en;

export function formatMessage(
  template: string,
  vars: Record<string, string | number>,
): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) =>
    key in vars ? String(vars[key]) : `{${key}}`,
  );
}
