/**
 * Validates that a rating value is an integer between 1 and 10 (inclusive).
 * Used for authority_rating and discussion_rating fields.
 */
export function isValidRating(value: number): boolean {
  return Number.isInteger(value) && value >= 1 && value <= 10;
}
