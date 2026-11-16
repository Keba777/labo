'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, List, MagnifyingGlass, Moon, QrCode, SignOut, Sun, UserCircle } from '@phosphor-icons/react';
import { api, post } from '@/lib/api';
import { disconnectSocket, useSession } from '@/lib/session';
import type { Notification } from '@/lib/types';
import { ago, cn } from '@/lib/utils';
import { Avatar } from '@/components/ui/misc';
import { Kbd } from '@/components/ui/badge';
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger, Pop } from '@/components/ui/overlay';
import { toggleTheme } from './theme';

export function Topbar({ onSearch, onMenu }: { onSearch: () => void; onMenu: () => void }) {
  const { me } = useSession();
  const router = useRouter();

  const logout = async () => {
    await post('/auth/logout').catch(() => undefined);
    disconnectSocket();
    router.replace('/login');
    router.refresh();
  };

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-line bg-paper/85 px-4 backdrop-blur-md lg:px-6">
      <button className="-ml-1 rounded-md p-1.5 text-muted hover:bg-surface-2 lg:hidden" onClick={onMenu} aria-label="Open menu">
        <List className="size-5" />
      </button>

      <button onClick={onSearch} className="group flex h-8.5 w-full max-w-[420px] items-center gap-2 rounded-md border border-line bg-surface px-2.5 text-[13px] text-faint transition-colors hover:border-line-2">
        <MagnifyingGlass className="size-4 text-muted" />
        <span className="flex-1 truncate text-left">Search or jump to…</span>
        <span className="hidden gap-0.5 sm:flex">
          <Kbd>⌘</Kbd>
          <Kbd>K</Kbd>
        </span>
      </button>

      <div className="ml-auto flex items-center gap-1">
        <Link href="/scan" className="flex h-8 items-center gap-1.5 rounded-md px-2 text-[13px] text-ink-2 hover:bg-surface-2 hover:text-ink" title="Scan a QR label">
          <QrCode className="size-[18px]" />
          <span className="hidden md:inline">Scan</span>
        </Link>
        <button onClick={toggleTheme} className="grid size-8 place-items-center rounded-md text-ink-2 hover:bg-surface-2 hover:text-ink" aria-label="Toggle theme">
          <Moon className="size-[18px] dark:hidden" />
          <Sun className="hidden size-[18px] dark:block" />
        </button>
        <Notifications />
        <Menu>
          <MenuTriggerAvatar name={me?.user.name ?? ''} />
          <MenuContent>
            <div className="px-2 py-2">
              <div className="text-[13px] font-medium">{me?.user.name}</div>
              <div className="truncate text-[12px] text-muted">{me?.user.email}</div>
            </div>
            <MenuSeparator />
            <MenuItem onSelect={() => router.push('/settings')}>
              <UserCircle className="size-4" /> Profile & security
            </MenuItem>
            <MenuItem onSelect={logout} danger>
              <SignOut className="size-4" /> Sign out
            </MenuItem>
          </MenuContent>
        </Menu>
      </div>
    </header>
  );
}

function MenuTriggerAvatar({ name }: { name: string }) {
  return (
    <MenuTrigger className="ml-1 rounded-full outline-offset-2" aria-label="Account">
      <Avatar name={name || '?'} size={30} />
    </MenuTrigger>
  );
}

function Notifications() {
  const qc = useQueryClient();
  const router = useRouter();
  const { data } = useQuery({ queryKey: ['notifications'], queryFn: () => api<{ items: Notification[]; unread: number }>('/notifications?limit=25'), refetchInterval: 60_000 });
  const readAll = useMutation({ mutationFn: () => post('/notifications/read-all'), onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }) });
  const readOne = useMutation({ mutationFn: (id: string) => post(`/notifications/${id}/read`), onSuccess: () => qc.invalidateQueries({ queryKey: ['notifications'] }) });
  const tone = { info: 'bg-info', success: 'bg-ok', warning: 'bg-warn', danger: 'bg-danger' };

  return (
    <Pop
      className="w-[380px] max-w-[calc(100vw-24px)]"
      trigger={
        <button className="relative grid size-8 place-items-center rounded-md text-ink-2 hover:bg-surface-2 hover:text-ink" aria-label="Notifications">
          <Bell className="size-[18px]" />
          {!!data?.unread && <span className="absolute right-1 top-1 grid h-[15px] min-w-[15px] place-items-center rounded-full bg-accent px-1 font-mono text-[9.5px] font-semibold text-white">{data.unread > 9 ? '9+' : data.unread}</span>}
        </button>
      }
    >
      <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
        <span className="text-[13px] font-semibold">Notifications</span>
        {!!data?.unread && (
          <button onClick={() => readAll.mutate()} className="text-[12px] text-muted hover:text-ink">
            Mark all read
          </button>
        )}
      </div>
      <div className="scrollbar-thin max-h-[420px] overflow-y-auto">
        {!data?.items.length && <div className="px-4 py-10 text-center text-[13px] text-muted">You're all caught up.</div>}
        {data?.items.map((n) => (
          <button
            key={n._id}
            onClick={() => {
              if (!n.readAt) readOne.mutate(n._id);
              if (n.link) router.push(n.link);
            }}
            className={cn('flex w-full gap-3 border-b border-line px-4 py-3 text-left last:border-0 hover:bg-surface-2', !n.readAt && 'bg-accent-soft/40')}
          >
            <span className={cn('mt-1.5 size-1.5 shrink-0 rounded-full', n.readAt ? 'bg-transparent' : tone[n.tone])} />
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] font-medium leading-snug text-ink">{n.title}</span>
              {n.body && <span className="mt-0.5 line-clamp-2 block text-[12.5px] text-muted">{n.body}</span>}
              <span className="mt-1 block text-[11.5px] text-faint">{ago(n.createdAt)}</span>
            </span>
          </button>
        ))}
      </div>
    </Pop>
  );
}
