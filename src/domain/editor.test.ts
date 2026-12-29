import { describe, expect, it } from 'vitest';
import { buildPatch } from './editor';
import type { MetadataFields } from './types';

const fields: MetadataFields = {
  title: null, artist: 'A', album: 'B', albumArtist: null, genre: null, yearText: '2001',
  trackNumber: 2, trackTotal: 12, discNumber: null, discTotal: null,
};

describe('buildPatch', () => {
  it('omits untouched fields, so a filename fallback never becomes a tag', () => {
    expect(buildPatch(fields, { yearText: '2002' }, 'ID3v2.3').patch).toEqual({
      yearText: { action: 'set', value: '2002' },
    });
  });

  it('treats an emptied field as clear only when there was a value', () => {
    expect(buildPatch(fields, { artist: '', title: '', trackNumber: '' }, null).patch).toEqual({
      artist: { action: 'clear' }, trackNumber: { action: 'clear' },
    });
  });

  it('ignores values typed back to the original', () => {
    expect(buildPatch(fields, { album: 'B', trackNumber: '2' }, null).patch).toEqual({});
  });

  it('validates numbers and the ID3v2.3 year', () => {
    const result = buildPatch(fields, { trackNumber: '0', yearText: '2001-05' }, 'ID3v2.3');
    expect(Object.keys(result.errors).sort()).toEqual(['trackNumber', 'yearText']);
    expect(buildPatch(fields, { yearText: '2001-05' }, 'ID3v2.4').errors).toEqual({});
  });
});
