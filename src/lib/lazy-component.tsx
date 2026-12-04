'use client';

import { createElement, useCallback, useEffect, useState, type ComponentType } from 'react';
import { Button } from '@/components/ui/Button';

/**
 * Like React.lazy, with two differences: the code can be fetched before it is needed, and a failed
 * download (offline, or a new deployment) can be retried. React.lazy remembers a failure forever.
 */
export function lazyComponent<Props extends object>(
  load: () => Promise<ComponentType<Props>>,
  messages: { loading: string; failed: string },
) {
  let loaded: ComponentType<Props> | null = null;
  let request: Promise<ComponentType<Props>> | null = null;

  const fetchOnce = () => {
    request ??= load().then(
      (component) => (loaded = component),
      (error: unknown) => {
        request = null;
        throw error;
      },
    );
    return request;
  };

  function LazyComponent(props: Props) {
    const [state, setState] = useState<'loading' | 'failed' | 'ready'>(loaded ? 'ready' : 'loading');

    const start = useCallback(() => {
      setState('loading');
      fetchOnce().then(() => setState('ready'), (error: unknown) => {
        console.error(messages.failed, error);
        setState('failed');
      });
    }, []);
    useEffect(() => {
      if (!loaded) start();
    }, [start]);

    if (state === 'ready' && loaded) return createElement(loaded, props);
    if (state === 'failed') {
      return (
        <div role="alert" className="m-auto flex flex-col items-center gap-4 p-8 text-center text-sm text-(--text-muted)">
          <p>{messages.failed}</p>
          <Button onClick={start}>Try again</Button>
        </div>
      );
    }
    return <p role="status" className="m-auto text-sm text-(--text-muted)">{messages.loading}</p>;
  }

  return {
    Component: LazyComponent,
    /** Safe to call often. A failure is reported when the component is rendered. */
    preload: () => { fetchOnce().catch(() => undefined); },
  };
}
