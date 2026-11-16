'use client';
import { motion } from 'motion/react';

/** Route transition: short fade + 8px rise. Only on navigation, never on data refresh. */
export default function Template({ children }: { children: React.ReactNode }) {
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}>
      {children}
    </motion.div>
  );
}
