'use client';
import { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { AnimatePresence, motion } from 'motion/react';
import { SessionProvider, useSession } from '@/lib/session';
import { Sidebar } from '@/components/shell/sidebar';
import { Topbar } from '@/components/shell/topbar';
import { CommandPalette } from '@/components/shell/command-palette';
import { NAV } from '@/components/shell/nav';
import { LogoMark } from '@/components/brand/logo';

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider>
      <Shell>{children}</Shell>
    </SessionProvider>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  const [cmd, setCmd] = useState(false);
  const [mobileNav, setMobileNav] = useState(false);
  const { loading, lab, me } = useSession();
  const router = useRouter();
  const path = usePathname();
  const gPressed = useRef(0);

  useEffect(() => setMobileNav(false), [path]);

  // Keyboard: ⌘K palette, "G then letter" navigation, N new booking.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const typing = t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName);
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmd((v) => !v);
        return;
      }
      if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === '/') {
        e.preventDefault();
        setCmd(true);
      } else if (e.key.toLowerCase() === 'g') {
        gPressed.current = Date.now();
      } else if (Date.now() - gPressed.current < 900) {
        const item = NAV.flatMap((g) => g.items).find((i) => i.key?.toLowerCase() === e.key.toLowerCase());
        if (item) router.push(item.href);
        gPressed.current = 0;
      } else if (e.key.toLowerCase() === 'n' && !document.querySelector('[role="dialog"]')) {
        router.push('/bookings?new=1');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [router]);

  if (loading || !lab) {
    return (
      <div className="grid min-h-screen place-items-center bg-paper">
        {me && me.labs.length === 0 ? (
          <div className="max-w-sm text-center">
            <LogoMark className="mx-auto size-10" />
            <h1 className="mt-4 font-serif text-2xl">No lab yet</h1>
            <p className="mt-2 text-[13.5px] text-muted">Your account isn't a member of any lab. Ask a lab manager to invite you.</p>
          </div>
        ) : (
          <motion.div animate={{ opacity: [0.4, 1, 0.4] }} transition={{ duration: 1.4, repeat: Infinity }}>
            <LogoMark className="size-9" />
          </motion.div>
        )}
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-paper">
      <aside className="sticky top-0 hidden h-screen lg:block">
        <Sidebar />
      </aside>
      <AnimatePresence>
        {mobileNav && (
          <>
            <motion.div className="fixed inset-0 z-40 bg-ink/30 lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setMobileNav(false)} />
            <motion.aside className="fixed inset-y-0 left-0 z-50 lg:hidden" initial={{ x: -240 }} animate={{ x: 0 }} exit={{ x: -240 }} transition={{ type: 'spring', stiffness: 420, damping: 38 }}>
              <Sidebar onNavigate={() => setMobileNav(false)} />
            </motion.aside>
          </>
        )}
      </AnimatePresence>
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar onSearch={() => setCmd(true)} onMenu={() => setMobileNav(true)} />
        <main className="mx-auto w-full max-w-[1320px] flex-1 px-4 py-6 lg:px-8 lg:py-8">{children}</main>
      </div>
      <CommandPalette open={cmd} setOpen={setCmd} />
    </div>
  );
}
