'use client';

import React from 'react';
import { useBooklit } from '@/context/BooklitContext';
import { RecoveryCodeSheet } from './RecoveryCodeSheet';

/**
 * Renders the one-time recovery-code sheet above every screen, so the code stays
 * visible even when signing in immediately swaps the auth screen for the app.
 */
export function RecoveryCodeHost() {
  const { recoveryCodeNotice, dismissRecoveryCodeNotice } = useBooklit();
  if (!recoveryCodeNotice) return null;

  return (
    <RecoveryCodeSheet
      code={recoveryCodeNotice.code}
      username={recoveryCodeNotice.username}
      onClose={dismissRecoveryCodeNotice}
    />
  );
}
