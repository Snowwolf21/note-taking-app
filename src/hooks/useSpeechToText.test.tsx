// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { useSpeechToText } from './useSpeechToText';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('useSpeechToText Hook', () => {
  let rootContainer: HTMLDivElement;
  let root: Root;

  let mockRecognitionInstance: {
    continuous: boolean;
    interimResults: boolean;
    lang: string;
    start: ReturnType<typeof vi.fn>;
    stop: ReturnType<typeof vi.fn>;
    abort: ReturnType<typeof vi.fn>;
    onstart: (() => void) | null;
    onend: (() => void) | null;
    onerror: ((e: { error: string }) => void) | null;
    onresult: ((e: { resultIndex: number; results: Array<Array<{ transcript: string }>> }) => void) | null;
  };

  beforeEach(() => {
    rootContainer = document.createElement('div');
    document.body.appendChild(rootContainer);
    root = createRoot(rootContainer);

    mockRecognitionInstance = {
      continuous: false,
      interimResults: false,
      lang: 'en-US',
      start: vi.fn(),
      stop: vi.fn(),
      abort: vi.fn(),
      onstart: null,
      onend: null,
      onerror: null,
      onresult: null,
    };

    const MockSpeechRecognition = vi.fn(function () {
      return mockRecognitionInstance;
    });

    (window as unknown as { SpeechRecognition: unknown }).SpeechRecognition = MockSpeechRecognition;
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    rootContainer.remove();
    delete (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition;
    delete (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition;
  });

  it('detects browser support when SpeechRecognition exists and triggers start/stop', () => {
    let hookResult: ReturnType<typeof useSpeechToText> | null = null;

    function TestComponent() {
      hookResult = useSpeechToText();
      return (
        <button
          id="listen-toggle"
          onClick={() => hookResult?.toggleListening()}
        >
          {hookResult.isListening ? 'Listening' : 'Idle'}
        </button>
      );
    }

    act(() => {
      root.render(<TestComponent />);
    });

    expect(hookResult).not.toBeNull();
    expect(hookResult!.isSupported).toBe(true);
    expect(hookResult!.isListening).toBe(false);

    // Click toggle to start listening
    const btn = rootContainer.querySelector('#listen-toggle') as HTMLButtonElement;
    act(() => {
      btn.click();
    });

    expect(mockRecognitionInstance.start).toHaveBeenCalledTimes(1);

    // Simulate recognition onstart
    act(() => {
      mockRecognitionInstance.onstart?.();
    });

    expect(hookResult!.isListening).toBe(true);
    expect(btn.textContent).toBe('Listening');

    // Click toggle to stop listening
    act(() => {
      btn.click();
    });

    expect(mockRecognitionInstance.stop).toHaveBeenCalled();
    expect(hookResult!.isListening).toBe(false);
  });

  it('delivers final transcripts via onTranscript callback', () => {
    const onTranscript = vi.fn();
    let hookResult: ReturnType<typeof useSpeechToText> | null = null;

    function TestComponent() {
      hookResult = useSpeechToText({ onTranscript });
      return <div id="status">{hookResult.isListening ? 'Active' : 'Off'}</div>;
    }

    act(() => {
      root.render(<TestComponent />);
    });

    act(() => {
      hookResult?.startListening();
    });

    // Simulate starting and receiving final speech
    act(() => {
      mockRecognitionInstance.onstart?.();
      const mockEvent = {
        resultIndex: 0,
        results: [
          Object.assign([{ transcript: 'Note transcription test' }], { isFinal: true, length: 1 }),
        ],
      };
      mockRecognitionInstance.onresult?.(mockEvent as unknown as Parameters<NonNullable<typeof mockRecognitionInstance.onresult>>[0]);
    });

    expect(onTranscript).toHaveBeenCalledWith('Note transcription test', true);
  });
});
