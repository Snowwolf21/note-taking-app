import { useState, useEffect, useRef, useCallback } from 'react';

interface UseToastTimerOptions {
  duration?: number;
  onDismiss: () => void;
  exitAnimationDurationMs?: number;
}

export function useToastTimer({
  duration = 3800,
  onDismiss,
  exitAnimationDurationMs = 280,
}: UseToastTimerOptions) {
  const [isExiting, setIsExiting] = useState(false);
  const [progress, setProgress] = useState(100);
  const [isPaused, setIsPaused] = useState(false);

  const remainingTimeRef = useRef(duration);
  const startTimeRef = useRef<number>(Date.now());
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const exitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;

  const triggerExit = useCallback(() => {
    setIsExiting((alreadyExiting) => {
      if (alreadyExiting) return true;

      // Allow exit slide animation to complete before removing from state
      exitTimerRef.current = setTimeout(() => {
        onDismissRef.current();
      }, exitAnimationDurationMs);

      return true;
    });
  }, [exitAnimationDurationMs]);

  const pause = useCallback(() => {
    setIsPaused(true);
  }, []);

  const resume = useCallback(() => {
    setIsPaused(false);
  }, []);

  useEffect(() => {
    return () => {
      if (exitTimerRef.current) clearTimeout(exitTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (isPaused || isExiting) return;

    startTimeRef.current = Date.now();
    const currentRemaining = remainingTimeRef.current;

    // Interval to smoothly update progress bar
    const interval = setInterval(() => {
      const elapsed = Date.now() - startTimeRef.current;
      const timeLeft = Math.max(0, currentRemaining - elapsed);
      setProgress((timeLeft / duration) * 100);
    }, 40);

    // Timeout to trigger exit
    timerRef.current = setTimeout(() => {
      clearInterval(interval);
      triggerExit();
    }, currentRemaining);

    return () => {
      clearInterval(interval);
      if (timerRef.current) clearTimeout(timerRef.current);
      // Record how much time was left when paused/cleaned up
      const elapsed = Date.now() - startTimeRef.current;
      remainingTimeRef.current = Math.max(0, remainingTimeRef.current - elapsed);
    };
  }, [isPaused, isExiting, duration, triggerExit]);

  return {
    isExiting,
    progress,
    isPaused,
    pause,
    resume,
    triggerExit,
  };
}
