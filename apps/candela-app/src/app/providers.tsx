'use client';

import { ConsentGate } from '@/components/auth/ConsentGate';
import { AuthProvider } from '@/lib/auth-context';
import { PendingSessionsSync } from '@/lib/pending-sessions';
import { ToastProvider } from '@/lib/toast-context';

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ToastProvider>
      <AuthProvider>
        <PendingSessionsSync />
        <ConsentGate>{children}</ConsentGate>
      </AuthProvider>
    </ToastProvider>
  );
}

