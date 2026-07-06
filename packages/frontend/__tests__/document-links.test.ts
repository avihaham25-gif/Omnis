import { describe, it, expect } from 'vitest';
import {
  resolveAssumptionsFetchUrl,
  resolveAssumptionsDocumentUrl,
  assumptionsFilenameFromLink,
} from '../src/utils/document-links';

const ROOM_ID = 'a1b2c3d4-e5f6-4789-a012-3456789abcde';
const FILENAME = `${ROOM_ID}.json`;

describe('document-links', () => {
  it('should build same-origin fetch URLs without API host', () => {
    expect(resolveAssumptionsFetchUrl(FILENAME, ROOM_ID)).toBe(
      `/data/assumptions/${FILENAME}?roomId=${ROOM_ID}`
    );
  });

  it('should resolve fetch URL from stored document link path', () => {
    expect(
      resolveAssumptionsFetchUrl(null, null, `/data/assumptions/${FILENAME}`)
    ).toBe(`/data/assumptions/${FILENAME}`);
  });

  it('should build absolute document URLs only for external viewing', () => {
    expect(resolveAssumptionsDocumentUrl(FILENAME, ROOM_ID)).toBe(
      `http://localhost:3000/data/assumptions/${FILENAME}?roomId=${ROOM_ID}`
    );
  });

  it('should extract filename from assumptions document link', () => {
    expect(assumptionsFilenameFromLink(`/data/assumptions/${FILENAME}`)).toBe(FILENAME);
  });
});
