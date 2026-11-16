import Image from 'next/image';
import Link from 'next/link';
import { Logo } from '@/components/brand/logo';

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-screen bg-paper lg:grid-cols-[minmax(440px,1fr)_1.1fr]">
      <div className="flex flex-col px-6 py-6 sm:px-12">
        <Link href="/" className="w-fit">
          <Logo />
        </Link>
        <div className="flex flex-1 items-center">
          <div className="mx-auto w-full max-w-[380px] py-12">{children}</div>
        </div>
        <p className="text-[12px] text-faint">© {new Date().getFullYear()} Labo · Built for university research labs</p>
      </div>
      <figure className="relative hidden overflow-hidden border-l border-line lg:block">
        <Image src="/images/auth-pipette.jpg" alt="A researcher pipetting a sample into a centrifuge tube" fill priority sizes="55vw" className="object-cover object-[30%_center]" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#14151a]/80 via-transparent to-transparent" />
        <figcaption className="absolute inset-x-0 bottom-0 p-10 text-[#f6f5f1]">
          <p className="max-w-[460px] font-serif text-[34px] leading-[1.1]">
            Every instrument, reagent and tube — <em>accounted for.</em>
          </p>
          <div className="mt-6 flex items-center gap-6 font-mono text-[11.5px] text-[#f6f5f1]/70">
            <span>LB-EQ-0002 · CFX96</span>
            <span>LB-2026-000184</span>
            <span>Freezer A · Rack 1 · D4</span>
          </div>
        </figcaption>
      </figure>
    </div>
  );
}
