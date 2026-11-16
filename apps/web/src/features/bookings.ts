'use client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { post } from '@/lib/api';
import type { Booking } from '@/lib/types';

type Action = 'approve' | 'reject' | 'cancel' | 'checkin' | 'checkout';
const DONE: Record<Action, string> = {
  approve: 'Booking approved',
  reject: 'Booking declined',
  cancel: 'Booking cancelled',
  checkin: 'Checked in — the instrument is yours',
  checkout: 'Checked out. Thanks for logging your session.',
};

export function useBookingAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, action, note }: { id: string; action: Action; note?: string }) => post<Booking>(`/bookings/${id}/${action}`, { note }),
    onSuccess: (_d, v) => {
      toast.success(DONE[v.action]);
      for (const k of ['bookings', 'dashboard', 'board', 'equipment-detail', 'equipment']) qc.invalidateQueries({ queryKey: [k] });
    },
  });
}

/** Within 15 min before start → end: the booking can be checked in. */
export function canCheckIn(b: Pick<Booking, 'status' | 'start' | 'end'>) {
  const now = Date.now();
  return b.status === 'approved' && now >= +new Date(b.start) - 15 * 60000 && now <= +new Date(b.end);
}
