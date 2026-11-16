'use client';
import { useState, type ReactNode } from 'react';
import { MutationCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster, toast } from 'sonner';
import { TipProvider } from './ui/overlay';
import { ApiError } from '@/lib/api';

export function Providers({ children }: { children: ReactNode }) {
  const [qc] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 20_000,
            refetchOnWindowFocus: true,
            retry: (count, err) => !(err instanceof ApiError && err.status < 500) && count < 2,
          },
        },
        // Every mutation error surfaces as a toast unless the form shows it inline.
        mutationCache: new MutationCache({
          onError: (err, _v, _c, m) => {
            if (m.meta?.silent) return;
            toast.error(err instanceof Error ? err.message : 'Something went wrong');
          },
        }),
      }),
  );
  return (
    <QueryClientProvider client={qc}>
      <TipProvider delayDuration={250}>{children}</TipProvider>
      <Toaster
        position="bottom-right"
        toastOptions={{
          classNames: {
            toast: '!rounded-lg !border !border-line !bg-surface !text-ink !shadow-[0_12px_32px_-12px_rgba(20,21,26,0.3)] !font-sans',
            description: '!text-muted',
          },
        }}
      />
    </QueryClientProvider>
  );
}
