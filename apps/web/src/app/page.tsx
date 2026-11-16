import type { Metadata } from 'next';
import { Landing } from '@/components/landing/landing';

export const metadata: Metadata = {
  title: { absolute: 'Labo — instruments, reagents and samples, accounted for' },
};

export default function Home() {
  return <Landing />;
}
