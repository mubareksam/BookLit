'use client';

import React, { useState } from 'react';
import { Check, Copy, Download, KeyRound, ShieldCheck, X } from 'lucide-react';

/**
 * Shown exactly once, right after a code is minted. The reader has to
 * acknowledge it, because there is no second chance to read it from the server
 * (only a salted hash is stored).
 */
export function RecoveryCodeSheet({
  code,
  username,
  onClose,
  reason = 'account',
}: {
  code: string;
  username?: string;
  onClose: () => void;
  reason?: 'account' | 'settings';
}) {
  const [copied, setCopied] = useState(false);
  const [confirmed, setConfirmed] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const download = () => {
    const body = [
      'Booklit recovery code',
      '',
      `Account: ${username ? `@${username}` : 'your Booklit account'}`,
      `Code: ${code}`,
      '',
      'Keep this somewhere safe. It resets your password if you lose it —',
      'it is the only reset path that does not need an email provider.',
      'Anyone with this code and your email can sign in, so treat it like a key.',
    ].join('\n');

    const blob = new Blob([body], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `booklit-recovery-${(username ?? 'code').replace(/[^a-z0-9_-]/gi, '')}.txt`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="recovery-code-title"
    >
      <div className="w-full max-w-md rounded-t-[8px] sm:rounded-[8px] card-paper-lift p-5 space-y-4 max-h-[90vh] overflow-y-auto pb-[calc(env(safe-area-inset-bottom)+1.25rem)]">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-9 h-9 rounded-full bg-emerald-600/12 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <KeyRound className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h2 id="recovery-code-title" className="text-base font-semibold leading-tight">
                {reason === 'settings' ? 'New recovery code' : 'Save your recovery code'}
              </h2>
              <p className="text-[11px] text-zinc-500">
                This replaces any older code and is shown only once.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 rounded-lg text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
          If you ever forget your password, this code plus your email resets it instantly —
          no email delivery needed. Write it on paper, not only in a screenshot.
        </p>

        <div className="rounded-[6px] border border-dashed border-emerald-600/40 bg-emerald-600/[0.06] px-4 py-3.5 text-center">
          <div className="text-[10px] uppercase tracking-[0.16em] text-emerald-700 dark:text-emerald-400 font-semibold">
            Recovery code
          </div>
          <div className="mt-1 font-mono text-[15px] sm:text-base font-semibold tracking-[0.14em] break-all">
            {code}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={copy} className="btn-ghost">
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied' : 'Copy'}
          </button>
          <button type="button" onClick={download} className="btn-ghost">
            <Download className="w-3.5 h-3.5" />
            Save file
          </button>
        </div>

        <label className="flex items-start gap-2.5 rounded-[4px] bg-zinc-100/70 dark:bg-zinc-800/60 px-3 py-2.5 cursor-pointer">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(e) => setConfirmed(e.target.checked)}
            className="mt-0.5 w-4 h-4 rounded border-zinc-300 text-emerald-600 focus:ring-emerald-600"
          />
          <span className="text-[11px] leading-snug text-zinc-600 dark:text-zinc-300">
            I have saved this code somewhere safe.
          </span>
        </label>

        <button
          type="button"
          onClick={onClose}
          disabled={!confirmed}
          className="btn-ink w-full disabled:opacity-40"
        >
          <ShieldCheck className="w-4 h-4" />
          {reason === 'settings' ? 'Done' : 'Start reading'}
        </button>
      </div>
    </div>
  );
}
