import { describe, it, expect } from 'vitest';
import { isValidRating } from './validation';

describe('isValidRating', () => {
  it('should accept integers 1 through 10', () => {
    for (let i = 1; i <= 10; i++) {
      expect(isValidRating(i)).toBe(true);
    }
  });

  it('should reject 0', () => {
    expect(isValidRating(0)).toBe(false);
  });

  it('should reject 11', () => {
    expect(isValidRating(11)).toBe(false);
  });

  it('should reject negative numbers', () => {
    expect(isValidRating(-1)).toBe(false);
    expect(isValidRating(-100)).toBe(false);
  });

  it('should reject non-integer numbers', () => {
    expect(isValidRating(1.5)).toBe(false);
    expect(isValidRating(5.5)).toBe(false);
    expect(isValidRating(9.9)).toBe(false);
  });

  it('should reject NaN', () => {
    expect(isValidRating(NaN)).toBe(false);
  });

  it('should reject Infinity', () => {
    expect(isValidRating(Infinity)).toBe(false);
    expect(isValidRating(-Infinity)).toBe(false);
  });
});
