'use client';
import * as D from '@radix-ui/react-dialog';
import * as M from '@radix-ui/react-dropdown-menu';
import * as T from '@radix-ui/react-tooltip';
import * as P from '@radix-ui/react-popover';
import { AnimatePresence, motion } from 'motion/react';
import { X } from '@phosphor-icons/react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

const spring = { type: 'spring', stiffness: 420, damping: 36, mass: 0.8 } as const;

/** Centered modal. */
export function Modal({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  width = 'max-w-[480px]',
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  width?: string;
}) {
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <AnimatePresence>
        {open && (
          <D.Portal forceMount>
            <D.Overlay asChild forceMount>
              <motion.div className="fixed inset-0 z-50 bg-ink/25 backdrop-blur-[1px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} />
            </D.Overlay>
            <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto p-4">
              <D.Content asChild forceMount aria-describedby={undefined}>
                <motion.div
                  className={cn('w-full rounded-lg border border-line bg-surface shadow-[0_24px_60px_-20px_rgba(20,21,26,0.35)] focus:outline-none', width)}
                  initial={{ opacity: 0, scale: 0.97, y: 6 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.98, y: 4, transition: { duration: 0.12 } }}
                  transition={spring}
                >
                  <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
                    <div>
                      <D.Title className="text-[15px] font-semibold text-ink">{title}</D.Title>
                      {description && <D.Description className="mt-0.5 text-[13px] text-muted">{description}</D.Description>}
                    </div>
                    <D.Close className="-mr-1.5 -mt-0.5 rounded-md p-1.5 text-muted hover:bg-surface-2 hover:text-ink" aria-label="Close">
                      <X className="size-4" />
                    </D.Close>
                  </div>
                  <div className="px-5 py-4">{children}</div>
                  {footer && <div className="flex justify-end gap-2 border-t border-line bg-paper/60 px-5 py-3">{footer}</div>}
                </motion.div>
              </D.Content>
            </div>
          </D.Portal>
        )}
      </AnimatePresence>
    </D.Root>
  );
}

/** Right-hand drawer for detail panels and longer forms. */
export function Drawer({ open, onOpenChange, title, subtitle, children, footer, width = 'w-[460px]' }: { open: boolean; onOpenChange: (v: boolean) => void; title: ReactNode; subtitle?: ReactNode; children: ReactNode; footer?: ReactNode; width?: string }) {
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <AnimatePresence>
        {open && (
          <D.Portal forceMount>
            <D.Overlay asChild forceMount>
              <motion.div className="fixed inset-0 z-50 bg-ink/20" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} />
            </D.Overlay>
            <D.Content asChild forceMount aria-describedby={undefined}>
              <motion.aside
                className={cn('fixed inset-y-0 right-0 z-50 flex max-w-[100vw] flex-col border-l border-line bg-surface focus:outline-none', width)}
                initial={{ x: '100%' }}
                animate={{ x: 0 }}
                exit={{ x: '100%', transition: { duration: 0.18, ease: [0.4, 0, 1, 1] } }}
                transition={spring}
              >
                <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
                  <div className="min-w-0">
                    <D.Title className="truncate text-[15px] font-semibold">{title}</D.Title>
                    {subtitle && <div className="mt-0.5 text-[13px] text-muted">{subtitle}</div>}
                  </div>
                  <D.Close className="-mr-1.5 rounded-md p-1.5 text-muted hover:bg-surface-2 hover:text-ink" aria-label="Close">
                    <X className="size-4" />
                  </D.Close>
                </div>
                <div className="scrollbar-thin flex-1 overflow-y-auto px-5 py-4">{children}</div>
                {footer && <div className="flex justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>}
              </motion.aside>
            </D.Content>
          </D.Portal>
        )}
      </AnimatePresence>
    </D.Root>
  );
}

export const Menu = M.Root;
export const MenuTrigger = M.Trigger;
export function MenuContent({ children, align = 'end', className }: { children: ReactNode; align?: 'start' | 'end' | 'center'; className?: string }) {
  return (
    <M.Portal>
      <M.Content
        align={align}
        sideOffset={6}
        className={cn(
          'z-50 min-w-[200px] rounded-lg border border-line bg-surface p-1 shadow-[0_12px_32px_-12px_rgba(20,21,26,0.3)] data-[state=open]:animate-[menu-in_120ms_ease-out]',
          className,
        )}
      >
        {children}
      </M.Content>
    </M.Portal>
  );
}
export function MenuItem({ children, onSelect, danger, className }: { children: ReactNode; onSelect?: () => void; danger?: boolean; className?: string }) {
  return (
    <M.Item
      onSelect={onSelect}
      className={cn('flex h-8 cursor-pointer select-none items-center gap-2 rounded-md px-2 text-[13px] outline-none data-[highlighted]:bg-surface-2', danger ? 'text-danger' : 'text-ink-2 data-[highlighted]:text-ink', className)}
    >
      {children}
    </M.Item>
  );
}
export const MenuSeparator = () => <M.Separator className="my-1 h-px bg-line" />;
export const MenuLabel = ({ children }: { children: ReactNode }) => <M.Label className="px-2 pb-1 pt-1.5 text-[11px] font-medium uppercase tracking-wider text-faint">{children}</M.Label>;

export function Tip({ content, children, side = 'top' }: { content: ReactNode; children: ReactNode; side?: 'top' | 'bottom' | 'left' | 'right' }) {
  return (
    <T.Root delayDuration={250}>
      <T.Trigger asChild>{children}</T.Trigger>
      <T.Portal>
        <T.Content side={side} sideOffset={6} className="z-[60] max-w-[260px] rounded-md bg-ink px-2 py-1 text-[12px] leading-snug text-paper">
          {content}
        </T.Content>
      </T.Portal>
    </T.Root>
  );
}
export const TipProvider = T.Provider;

export function Pop({ trigger, children, align = 'end', className }: { trigger: ReactNode; children: ReactNode; align?: 'start' | 'end' | 'center'; className?: string }) {
  return (
    <P.Root>
      <P.Trigger asChild>{trigger}</P.Trigger>
      <P.Portal>
        <P.Content align={align} sideOffset={8} className={cn('z-50 rounded-lg border border-line bg-surface shadow-[0_16px_40px_-16px_rgba(20,21,26,0.35)] focus:outline-none', className)}>
          {children}
        </P.Content>
      </P.Portal>
    </P.Root>
  );
}
