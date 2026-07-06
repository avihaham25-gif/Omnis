import { describe, it, expect } from 'vitest';
import { calculateRoomAuthorityScore } from '../src/services/report-engine';

describe('calculateRoomAuthorityScore', () => {
  it('returns 1 when all scores are 0', () => {
    expect(calculateRoomAuthorityScore([0, 0, 0])).toBe(1);
  });

  it('returns 1 for single participant with score 0', () => {
    expect(calculateRoomAuthorityScore([0])).toBe(1);
  });

  it('returns the score for single participant', () => {
    expect(calculateRoomAuthorityScore([75])).toBe(75);
  });

  it('returns max(score, 1) for single participant with low score', () => {
    expect(calculateRoomAuthorityScore([0])).toBe(1);
    expect(calculateRoomAuthorityScore([1])).toBe(1);
  });

  it('computes weighted average for multiple participants', () => {
    // Scores: [80, 60]
    // Σ(R_i³) = 80³ + 60³ = 512000 + 216000 = 728000
    // Σ(R_i²) = 80² + 60² = 6400 + 3600 = 10000
    // Result = 728000 / 10000 = 72.8 → rounds to 73
    expect(calculateRoomAuthorityScore([80, 60])).toBe(73);
  });

  it('gives higher weight to experts with higher scores', () => {
    // [100, 10] → Σ(R³) = 1000000 + 1000 = 1001000, Σ(R²) = 10000 + 100 = 10100
    // Result = 1001000 / 10100 ≈ 99.1 → 99
    const result = calculateRoomAuthorityScore([100, 10]);
    expect(result).toBe(99);
  });

  it('clamps result to maximum 100', () => {
    expect(calculateRoomAuthorityScore([100, 100, 100])).toBe(100);
  });

  it('clamps result to minimum 1', () => {
    expect(calculateRoomAuthorityScore([0, 0])).toBe(1);
  });

  it('always returns an integer', () => {
    const result = calculateRoomAuthorityScore([33, 67, 50]);
    expect(Number.isInteger(result)).toBe(true);
  });

  it('result is always in [1, 100] range', () => {
    const testCases = [
      [0], [1], [50], [100],
      [0, 0], [100, 100],
      [10, 20, 30, 40, 50],
      [1, 1, 1, 1, 1],
    ];
    for (const scores of testCases) {
      const result = calculateRoomAuthorityScore(scores);
      expect(result).toBeGreaterThanOrEqual(1);
      expect(result).toBeLessThanOrEqual(100);
      expect(Number.isInteger(result)).toBe(true);
    }
  });
});
