import type { MetadataFields, MetadataPatch } from './types';

export const textKeys = ['title', 'artist', 'album', 'albumArtist', 'genre', 'yearText'] as const;
export const numberKeys = ['trackNumber', 'discNumber'] as const;
export const editorKeys = [...textKeys, ...numberKeys] as const;
export type EditorKey = (typeof editorKeys)[number];

/** Only fields the user touched appear here. */
export type Draft = Partial<Record<EditorKey, string>>;

export interface PatchResult {
  patch: MetadataPatch;
  errors: Partial<Record<EditorKey, string>>;
}

/**
 * Untouched fields are omitted (unchanged). A touched field that is now empty means
 * clear, but only if the file actually had a value.
 */
export function buildPatch(original: MetadataFields, draft: Draft, tagVersion: string | null): PatchResult {
  const patch: MetadataPatch = {};
  const errors: PatchResult['errors'] = {};
  for (const key of textKeys) {
    const value = draft[key];
    if (value === undefined || value === (original[key] ?? '')) continue;
    if (value.trim() === '') {
      if (original[key] !== null) patch[key] = { action: 'clear' };
    } else if (value.length > 1000) {
      errors[key] = 'Use 1000 characters or fewer.';
    } else if (key === 'yearText' && tagVersion !== 'ID3v2.4' && !/^\d{4}$/.test(value)) {
      errors[key] = 'This file stores a four-digit year only.';
    } else {
      patch[key] = { action: 'set', value };
    }
  }
  for (const key of numberKeys) {
    const value = draft[key]?.trim();
    if (value === undefined || value === String(original[key] ?? '')) continue;
    if (value === '') {
      patch[key] = { action: 'clear' };
    } else if (!/^\d{1,4}$/.test(value) || Number(value) === 0) {
      errors[key] = 'Enter a number from 1 to 9999.';
    } else if (Number(value) !== original[key]) {
      patch[key] = { action: 'set', value: Number(value) };
    }
  }
  return { patch, errors };
}
