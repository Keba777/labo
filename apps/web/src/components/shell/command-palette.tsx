'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Command } from 'cmdk';
import * as D from '@radix-ui/react-dialog';
import { AnimatePresence, motion } from 'motion/react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, CalendarPlus, MagnifyingGlass, QrCode, Moon, Plus } from '@phosphor-icons/react';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { StatusBadge, Kbd } from '@/components/ui/badge';
import { NAV } from './nav';
import { toggleTheme } from './theme';

type Group = { label: string; items: { id: string; title: string; meta?: string; status?: string; href: string }[] };

export function CommandPalette({ open, setOpen }: { open: boolean; setOpen: (v: boolean) => void }) {
  const router = useRouter();
  const { can, lab } = useSession();
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');

  useEffect(() => {
    const t = setTimeout(() => setDebounced(q.trim()), 160);
    return () => clearTimeout(t);
  }, [q]);
  useEffect(() => {
    if (!open) setQ('');
  }, [open]);

  const { data, isFetching } = useQuery({
    queryKey: ['search', lab?.id, debounced],
    queryFn: () => api<{ groups: Group[] }>(`/search?q=${encodeURIComponent(debounced)}`),
    enabled: open && debounced.length >= 2,
    placeholderData: (p) => p,
  });

  const go = (href: string) => {
    setOpen(false);
    router.push(href);
  };

  const pages = NAV.flatMap((g) => g.items).filter((i) => !i.perm || can(i.perm));

  return (
    <D.Root open={open} onOpenChange={setOpen}>
      <AnimatePresence>
        {open && (
          <D.Portal forceMount>
            <D.Overlay asChild forceMount>
              <motion.div className="fixed inset-0 z-50 bg-ink/25" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.12 }} />
            </D.Overlay>
            <D.Content asChild forceMount aria-describedby={undefined}>
              <motion.div
                className="fixed left-1/2 top-[14vh] z-50 w-[min(640px,calc(100vw-32px))] -translate-x-1/2 overflow-hidden rounded-xl border border-line bg-surface shadow-[0_32px_80px_-24px_rgba(20,21,26,0.45)]"
                initial={{ opacity: 0, scale: 0.98 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.98 }}
                transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
              >
                <D.Title className="sr-only">Search Labo</D.Title>
                <Command shouldFilter={debounced.length < 2} loop className="[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-[0.08em] [&_[cmdk-group-heading]]:text-faint">
                  <div className="flex items-center gap-2.5 border-b border-line px-4">
                    <MagnifyingGlass className="size-4 text-muted" />
                    <Command.Input value={q} onValueChange={setQ} placeholder="Search instruments, samples, reagents, CAS numbers…" className="h-12 flex-1 bg-transparent text-[14.5px] text-ink outline-none placeholder:text-faint" autoFocus />
                    {isFetching && <span className="size-3.5 animate-spin rounded-full border-[1.5px] border-muted border-r-transparent" />}
                    <Kbd>esc</Kbd>
                  </div>
                  <Command.List className="scrollbar-thin max-h-[420px] overflow-y-auto p-1.5 pb-2">
                    <Command.Empty className="px-3 py-10 text-center text-[13px] text-muted">{debounced.length >= 2 ? `Nothing matches “${debounced}”.` : 'Type to search.'}</Command.Empty>

                    {debounced.length >= 2 &&
                      data?.groups.map((g) => (
                        <Command.Group key={g.label} heading={g.label}>
                          {g.items.map((i) => (
                            <Item key={i.id} value={`${g.label}-${i.id}`} onSelect={() => go(i.href)}>
                              <span className="flex-1 truncate">{i.title}</span>
                              {i.meta && <span className="font-mono text-[11.5px] text-muted">{i.meta}</span>}
                              {i.status && <StatusBadge status={i.status} />}
                            </Item>
                          ))}
                        </Command.Group>
                      ))}

                    {debounced.length < 2 && (
                      <>
                        <Command.Group heading="Actions">
                          {can('booking:create') && (
                            <Item value="new booking" onSelect={() => go('/bookings?new=1')}>
                              <CalendarPlus className="size-4 text-muted" /> New booking <Kbd className="ml-auto">N</Kbd>
                            </Item>
                          )}
                          <Item value="scan qr code" onSelect={() => go('/scan')}>
                            <QrCode className="size-4 text-muted" /> Scan a QR label
                          </Item>
                          {can('sample:write') && (
                            <Item value="register sample" onSelect={() => go('/samples?new=1')}>
                              <Plus className="size-4 text-muted" /> Register a sample
                            </Item>
                          )}
                          <Item
                            value="toggle dark mode theme"
                            onSelect={() => {
                              toggleTheme();
                              setOpen(false);
                            }}
                          >
                            <Moon className="size-4 text-muted" /> Toggle dark mode
                          </Item>
                        </Command.Group>
                        <Command.Group heading="Go to">
                          {pages.map((p) => (
                            <Item key={p.href} value={`go ${p.label}`} onSelect={() => go(p.href)}>
                              <p.icon className="size-4 text-muted" /> {p.label}
                              {p.key && (
                                <span className="ml-auto flex gap-1">
                                  <Kbd>G</Kbd>
                                  <Kbd>{p.key}</Kbd>
                                </span>
                              )}
                            </Item>
                          ))}
                        </Command.Group>
                      </>
                    )}
                  </Command.List>
                </Command>
              </motion.div>
            </D.Content>
          </D.Portal>
        )}
      </AnimatePresence>
    </D.Root>
  );
}

function Item({ children, onSelect, value }: { children: React.ReactNode; onSelect: () => void; value: string }) {
  return (
    <Command.Item value={value} onSelect={onSelect} className="group flex h-9 cursor-pointer items-center gap-2.5 rounded-md px-3 text-[13.5px] text-ink-2 data-[selected=true]:bg-surface-2 data-[selected=true]:text-ink">
      {children}
      <ArrowRight className="size-3.5 text-faint opacity-0 group-data-[selected=true]:opacity-100" />
    </Command.Item>
  );
}
