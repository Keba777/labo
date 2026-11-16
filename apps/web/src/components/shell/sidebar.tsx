'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { motion } from 'motion/react';
import { CaretUpDown, Check } from '@phosphor-icons/react';
import { Logo } from '@/components/brand/logo';
import { Menu, MenuContent, MenuItem, MenuLabel, MenuTrigger } from '@/components/ui/overlay';
import { useSession } from '@/lib/session';
import { cn } from '@/lib/utils';
import { NAV } from './nav';

export function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const path = usePathname();
  const { me, lab, setLab, can } = useSession();

  return (
    <nav className="flex h-full w-[232px] flex-col border-r border-line bg-paper" aria-label="Main">
      <div className="flex h-14 items-center px-4">
        <Link href="/dashboard" onClick={onNavigate}>
          <Logo />
        </Link>
      </div>

      {/* Lab switcher */}
      <div className="px-3 pb-2">
        <Menu>
          <MenuTrigger className="flex w-full items-center gap-2.5 rounded-md border border-line bg-surface px-2.5 py-2 text-left transition-colors hover:border-line-2">
            <span className="grid size-7 shrink-0 place-items-center rounded-[5px] bg-ink font-mono text-[10.5px] font-semibold tracking-wider text-paper">{lab?.code ?? '—'}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-medium leading-tight">{lab?.name ?? 'Select a lab'}</span>
              <span className="block truncate text-[11.5px] text-muted">{lab?.roleLabel}</span>
            </span>
            <CaretUpDown className="size-3.5 shrink-0 text-muted" />
          </MenuTrigger>
          <MenuContent align="start" className="w-[232px]">
            <MenuLabel>Your labs</MenuLabel>
            {me?.labs.map((l) => (
              <MenuItem key={l.id} onSelect={() => setLab(l.id)}>
                <span className="font-mono text-[11px] text-muted">{l.code}</span>
                <span className="flex-1 truncate">{l.name}</span>
                {l.id === lab?.id && <Check className="size-3.5" />}
              </MenuItem>
            ))}
          </MenuContent>
        </Menu>
      </div>

      <div className="scrollbar-thin flex-1 overflow-y-auto px-3 pb-4">
        {NAV.map((group) => {
          const items = group.items.filter((i) => !i.perm || can(i.perm));
          if (!items.length) return null;
          return (
            <div key={group.section} className="mt-4">
              <div className="px-2 pb-1 text-[11px] font-medium uppercase tracking-[0.08em] text-faint">{group.section}</div>
              {items.map((item) => {
                const active = path === item.href || path.startsWith(item.href + '/');
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={onNavigate}
                    className={cn('relative flex h-8 items-center gap-2.5 rounded-md px-2 text-[13.5px] transition-colors', active ? 'font-medium text-ink' : 'text-ink-2 hover:bg-surface-2 hover:text-ink')}
                  >
                    {active && <motion.span layoutId="nav-active" className="absolute inset-0 rounded-md border border-line bg-surface" transition={{ type: 'spring', stiffness: 500, damping: 40 }} />}
                    <Icon className={cn('relative size-[17px]', active ? 'text-accent' : 'text-muted')} weight={active ? 'fill' : 'regular'} />
                    <span className="relative">{item.label}</span>
                  </Link>
                );
              })}
            </div>
          );
        })}
      </div>

      <div className="border-t border-line px-4 py-3 text-[11.5px] leading-relaxed text-faint">
        <span className="font-mono">v1.0</span> · {lab?.code ?? ''} · Addis Ababa
      </div>
    </nav>
  );
}
