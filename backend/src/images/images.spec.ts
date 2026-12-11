import { describe, expect, it } from 'vitest';
import {
  isImagePreset,
  isValidImageFileName,
  negotiateFormat,
} from './images.types';

describe('image proxy validation', () => {
  it('accepts only known presets', () => {
    expect(isImagePreset('poster-card')).toBe(true);
    expect(isImagePreset('backdrop')).toBe(true);
    expect(isImagePreset('original')).toBe(false);
    expect(isImagePreset('../../etc')).toBe(false);
    expect(isImagePreset('')).toBe(false);
  });

  it('accepts flat TMDB file names', () => {
    expect(isValidImageFileName('abc123XYZ.jpg')).toBe(true);
    expect(isValidImageFileName('a-b_c.png')).toBe(true);
    expect(isValidImageFileName('x.webp')).toBe(true);
  });

  it('rejects traversal, paths, and non-image names', () => {
    expect(isValidImageFileName('../secret.jpg')).toBe(false);
    expect(isValidImageFileName('..%2fsecret.jpg')).toBe(false);
    expect(isValidImageFileName('a/b.jpg')).toBe(false);
    expect(isValidImageFileName('a.jpg?x=1')).toBe(false);
    expect(isValidImageFileName('a.exe')).toBe(false);
    expect(isValidImageFileName('.jpg')).toBe(false);
    expect(isValidImageFileName('a..jpg')).toBe(false);
    expect(isValidImageFileName('')).toBe(false);
  });

  it('negotiates AVIF only when advertised', () => {
    expect(negotiateFormat('image/avif,image/webp,*/*')).toBe('avif');
    expect(negotiateFormat('image/webp,*/*')).toBe('webp');
    expect(negotiateFormat(undefined)).toBe('webp');
  });
});
