'use client';

import React, { useEffect, useState } from 'react';
import { BooklitLogo } from '@/components/BooklitLogo';
import { RefreshCw } from 'lucide-react';

/**
 * The first screen after the tap, and the honest one.
 *
 * A free instance sleeps when nobody is reading, so the first request can take
 * 20–40 seconds. A spinner that says nothing reads as a broken site; this says
 * what is happening, how long it has been, and — after a while — offers the one
 * action that helps. It never lies about progress it cannot see.
 */
export function WakingDesk({ onRetry }: { onRetry?: () => void }) {
  const [seconds, setSeconds] = useState(0);
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    const started = Date.now();
    const tick = window.setInterval(() => {
      const elapsed = Math.floor((Date.now() - started) / 1000);
      setSeconds(elapsed);
      if (elapsed >= 3) setSlow(true);
    }, 500);
    return () => window.clearInterval(tick);
  }, []);

  const retry = () => {
    if (onRetry) onRetry();
    else window.location.reload();
  };

  return (
    <div className="min-h-[100dvh] flex items-center justify-center bg-[color:var(--paper)] px-6">
      <div className="w-full max-w-sm flex flex-col items-center gap-4 text-center">
        <BooklitLogo size="lg" showWordmark={false} />
        <p className="hand text-xl text-[color:var(--ink-soft)]">
          {slow ? 'waking up your desk…' : 'opening your notebook…'}
        </p>

        {slow && (
          <div className="space-y-3 anim-rise">
            <p className="text-[12px] text-[color:var(--ink-mute)] leading-relaxed">
              Booklit rests on a free host and sleeps when nobody is reading. The first visit after
              a quiet spell waits for the lights to come on.
            </p>
            {seconds >= 25 && (
              <div className="space-y-2">
                <p className="text-[11px] text-[color:var(--ink-mute)]">
                  Longer than usual — {seconds}s. The desk may still be starting; retrying costs
                  nothing.
                </p>
                <button type="button" onClick={retry} className="btn-ghost mx-auto">
                  <RefreshCw className="w-3.5 h-3.5" />
                  Try again
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
