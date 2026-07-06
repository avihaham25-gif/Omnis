/** Accent palette aligned with heatmap super-topic clusters */
export const SUPER_TOPIC_ACCENTS = [
  { border: 'rgba(59, 130, 246, 0.35)', glow: 'rgba(59, 130, 246, 0.12)', dot: '#3b82f6' },
  { border: 'rgba(56, 161, 105, 0.35)', glow: 'rgba(56, 161, 105, 0.12)', dot: '#38a169' },
  { border: 'rgba(128, 90, 213, 0.35)', glow: 'rgba(128, 90, 213, 0.12)', dot: '#805ad5' },
  { border: 'rgba(221, 107, 32, 0.35)', glow: 'rgba(221, 107, 32, 0.12)', dot: '#dd6b20' },
  { border: 'rgba(229, 62, 62, 0.35)', glow: 'rgba(229, 62, 62, 0.12)', dot: '#e53e3e' },
  { border: 'rgba(49, 130, 206, 0.35)', glow: 'rgba(49, 130, 206, 0.12)', dot: '#3182ce' },
] as const;

export function accentForTopic(superTopicId: string) {
  let hash = 0;
  for (let i = 0; i < superTopicId.length; i++) {
    hash = (hash + superTopicId.charCodeAt(i) * (i + 1)) % SUPER_TOPIC_ACCENTS.length;
  }
  return SUPER_TOPIC_ACCENTS[hash];
}
