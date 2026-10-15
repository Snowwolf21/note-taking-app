import { describe, it, expect, vi } from 'vitest';
import { calculateReadingMetrics, applyMarkdownAction, insertTextAtCursor } from './markdown-tools';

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

  describe('applyMarkdownAction', () => {
    it('applies bold to selected text', () => {
      const mockTextarea = {
        value: 'Hello world',
        selectionStart: 6,
        selectionEnd: 11,
        setSelectionRange: vi.fn(),
        focus: vi.fn(),
        dispatchEvent: vi.fn(),
      } as unknown as HTMLTextAreaElement;

      const result = applyMarkdownAction(mockTextarea, 'bold');
      expect(result).toBe('Hello **world**');
    });

    it('inserts bold placeholder when no text is selected', () => {
      const mockTextarea = {
        value: 'Hello ',
        selectionStart: 6,
        selectionEnd: 6,
        setSelectionRange: vi.fn(),
        focus: vi.fn(),
        dispatchEvent: vi.fn(),
      } as unknown as HTMLTextAreaElement;

      const result = applyMarkdownAction(mockTextarea, 'bold');
      expect(result).toBe('Hello **bold text**');
    });

    it('applies italic format', () => {
      const mockTextarea = {
        value: 'Note taking',
        selectionStart: 0,
        selectionEnd: 4,
        setSelectionRange: vi.fn(),
        focus: vi.fn(),
        dispatchEvent: vi.fn(),
      } as unknown as HTMLTextAreaElement;

      const result = applyMarkdownAction(mockTextarea, 'italic');
      expect(result).toBe('*Note* taking');
    });

    it('applies heading formats', () => {
      const mockTextarea = {
        value: 'Title',
        selectionStart: 0,
        selectionEnd: 5,
        setSelectionRange: vi.fn(),
        focus: vi.fn(),
        dispatchEvent: vi.fn(),
      } as unknown as HTMLTextAreaElement;

      const resultH1 = applyMarkdownAction(mockTextarea, 'h1');
      expect(resultH1).toBe('# Title');
    });

    it('applies checklist and code format', () => {
      const mockTextarea = {
        value: 'Buy milk',
        selectionStart: 0,
        selectionEnd: 8,
        setSelectionRange: vi.fn(),
        focus: vi.fn(),
        dispatchEvent: vi.fn(),
      } as unknown as HTMLTextAreaElement;

      const resultCheck = applyMarkdownAction(mockTextarea, 'check');
      expect(resultCheck).toBe('- [ ] Buy milk');
    });

    it('toggles bold off when text is already bolded without stacking asterisks', () => {
      const mockTextarea = {
        value: '**Already bold**',
        selectionStart: 0,
        selectionEnd: 16,
        setSelectionRange: vi.fn(),
        focus: vi.fn(),
        dispatchEvent: vi.fn(),
      } as unknown as HTMLTextAreaElement;

      const result = applyMarkdownAction(mockTextarea, 'bold');
      expect(result).toBe('Already bold');
    });

    it('toggles heading off when clicked again and switches heading level cleanly without stacking hash signs', () => {
      const mockTextarea = {
        value: '# Heading One',
        selectionStart: 0,
        selectionEnd: 13,
        setSelectionRange: vi.fn(),
        focus: vi.fn(),
        dispatchEvent: vi.fn(),
      } as unknown as HTMLTextAreaElement;

      // Clicking H1 again toggles it off
      const toggledOff = applyMarkdownAction(mockTextarea, 'h1');
      expect(toggledOff).toBe('Heading One');

      // Now set back to # Heading One and click H2 -> switches cleanly without # #
      mockTextarea.value = '# Heading One';
      mockTextarea.selectionStart = 0;
      mockTextarea.selectionEnd = 13;
      const switchedToH2 = applyMarkdownAction(mockTextarea, 'h2');
      expect(switchedToH2).toBe('## Heading One');
    });

    it('toggles bullet list off when line is already bulleted', () => {
      const mockTextarea = {
        value: '- Item 1',
        selectionStart: 0,
        selectionEnd: 8,
        setSelectionRange: vi.fn(),
        focus: vi.fn(),
        dispatchEvent: vi.fn(),
      } as unknown as HTMLTextAreaElement;

      const toggled = applyMarkdownAction(mockTextarea, 'bullet');
      expect(toggled).toBe('Item 1');
    });
  });

  describe('insertTextAtCursor', () => {
    it('replaces highlighted selection with new text', () => {
      const mockTextarea = {
        value: 'The quick brown fox jumps',
        selectionStart: 10,
        selectionEnd: 19, // 'brown fox'
        setSelectionRange: vi.fn(),
        focus: vi.fn(),
        dispatchEvent: vi.fn(),
      } as unknown as HTMLTextAreaElement;

      const result = insertTextAtCursor(mockTextarea, 'golden retriever');
      expect(result).toBe('The quick golden retriever jumps');
      expect(mockTextarea.setSelectionRange).toHaveBeenCalledWith(26, 26);
    });

    it('inserts text at cursor position and adds leading space if needed', () => {
      const mockTextarea = {
        value: 'Hello',
        selectionStart: 5,
        selectionEnd: 5,
        setSelectionRange: vi.fn(),
        focus: vi.fn(),
        dispatchEvent: vi.fn(),
      } as unknown as HTMLTextAreaElement;

      const result = insertTextAtCursor(mockTextarea, 'world');
      expect(result).toBe('Hello world');
      expect(mockTextarea.setSelectionRange).toHaveBeenCalledWith(11, 11);
    });

    it('does not add double spaces when text already ends with space', () => {
      const mockTextarea = {
        value: 'Hello ',
        selectionStart: 6,
        selectionEnd: 6,
        setSelectionRange: vi.fn(),
        focus: vi.fn(),
        dispatchEvent: vi.fn(),
      } as unknown as HTMLTextAreaElement;

      const result = insertTextAtCursor(mockTextarea, 'world');
      expect(result).toBe('Hello world');
    });
  });
});
