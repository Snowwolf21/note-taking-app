import { describe, it, expect, vi } from 'vitest';
import { calculateReadingMetrics } from './markdown-tools';

describe('Markdown Tools Utility', () => {
  describe('calculateReadingMetrics', () => {
    it('handles empty string content', () => {
      const metrics = calculateReadingMetrics('');
      expect(metrics.words).toBe(0);
      expect(metrics.characters).toBe(0);
      expect(metrics.readingTimeMinutes).toBe(1);
    });

    it('calculates word and character counts accurately', () => {
      const text = 'The quick brown fox jumps over the lazy dog.';
      const metrics = calculateReadingMetrics(text);
      expect(metrics.words).toBe(9);
      expect(metrics.characters).toBe(44);
      expect(metrics.readingTimeMinutes).toBe(1);
    });

    it('computes reading time for longer texts', () => {
      const words = Array.from({ length: 450 }, () => 'word').join(' ');
      const metrics = calculateReadingMetrics(words);
      expect(metrics.words).toBe(450);
      expect(metrics.readingTimeMinutes).toBe(3); // 450 / 200 = 2.25 -> rounded up to 3
    });
  });
});
