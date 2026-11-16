import { cn } from '@/lib/utils';
import { Tip } from './overlay';

/**
 * GHS hazard pictograms, drawn as real red-bordered diamonds with simplified
 * black symbols (never emoji). Codes follow the UN GHS numbering.
 */
export const GHS_LABEL: Record<string, string> = {
  GHS01: 'Explosive',
  GHS02: 'Flammable',
  GHS03: 'Oxidizer',
  GHS04: 'Compressed gas',
  GHS05: 'Corrosive',
  GHS06: 'Acute toxicity',
  GHS07: 'Harmful / irritant',
  GHS08: 'Health hazard',
  GHS09: 'Environmental hazard',
};

function Symbol({ code }: { code: string }) {
  const k = { fill: '#111' };
  switch (code) {
    case 'GHS01':
      return (
        <g {...k}>
          <circle cx="12" cy="13.5" r="3" />
          <path d="M12 7.5v2M7.5 9l1.4 1.4M16.5 9l-1.4 1.4M6.5 13.5h2M15.5 13.5h2" stroke="#111" strokeWidth="1.1" />
        </g>
      );
    case 'GHS02':
      return (
        <g {...k}>
          <path d="M12 7c.4 2.1 2.9 3.3 2.9 6.1a2.9 2.9 0 0 1-5.8 0c0-1.3.7-2 1.3-2.7.1 1 .6 1.5 1.2 1.6-.6-1.8 0-3.6.4-5Z" />
          <rect x="8" y="16.8" width="8" height="1" />
        </g>
      );
    case 'GHS03':
      return (
        <g>
          <circle cx="12" cy="14.6" r="2.6" fill="none" stroke="#111" strokeWidth="1.2" />
          <path d="M12 6.8c.3 1.5 2 2.3 2 4.2a2 2 0 0 1-4 0c0-.9.5-1.4.9-1.9.1.7.4 1 .8 1.1-.4-1.2 0-2.4.3-3.4Z" fill="#111" />
        </g>
      );
    case 'GHS04':
      return <rect x="10" y="7.5" width="4" height="10" rx="2" fill="#111" />;
    case 'GHS05':
      return (
        <g {...k}>
          <path d="M7 9.5h4l-.6 1.2H7.6ZM13 9.5h4l-.6 1.2h-2.8Z" />
          <path d="M8.5 11.6v1M9.4 11.6v1.6M15 11.6v1M16 11.6v1.4" stroke="#111" strokeWidth=".7" />
          <rect x="6.5" y="15" width="4.5" height="2" rx=".4" />
          <path d="M13 15.2h3.6c.6 0 1 .8.8 1.8h-4.4Z" />
        </g>
      );
    case 'GHS06':
      return (
        <g {...k}>
          <path d="M12 7.2a3.2 3.2 0 0 0-3.2 3.2c0 1.1.5 1.8 1.1 2.2v1h4.2v-1c.6-.4 1.1-1.1 1.1-2.2A3.2 3.2 0 0 0 12 7.2Z" />
          <circle cx="10.8" cy="10.6" r=".8" fill="#fff" />
          <circle cx="13.2" cy="10.6" r=".8" fill="#fff" />
          <path d="M8 15.2l8 2.4M16 15.2l-8 2.4" stroke="#111" strokeWidth="1.2" strokeLinecap="round" />
        </g>
      );
    case 'GHS07':
      return (
        <g {...k}>
          <rect x="11.1" y="7.4" width="1.8" height="7" rx=".6" />
          <circle cx="12" cy="16.4" r="1.05" />
        </g>
      );
    case 'GHS08':
      return (
        <g {...k}>
          <circle cx="12" cy="8.4" r="1.4" />
          <path d="M9.4 10.6h5.2l.6 7H8.8Z" />
          <path d="M11.2 12.2l1.6-.6v4.6h-.9v-2.6l-.7.2Z" fill="#fff" />
        </g>
      );
    case 'GHS09':
      return (
        <g {...k}>
          <path d="M7 17.5h10" stroke="#111" strokeWidth=".9" />
          <path d="M8.3 17.3V12M8.3 13l-1.4-1.3M8.3 12.4l1.3-1.3" stroke="#111" strokeWidth=".8" />
          <path d="M11.4 15.4c1.2-1.4 3-1.4 4.4 0-1.4 1.3-3.2 1.3-4.4 0Zm4.4 0 1.1-.9v1.8Z" />
        </g>
      );
    default:
      return null;
  }
}

export function Hazard({ code, size = 20, className }: { code: string; size?: number; className?: string }) {
  return (
    <Tip content={`${code} · ${GHS_LABEL[code] ?? 'Hazard'}`}>
      <svg viewBox="0 0 24 24" width={size} height={size} className={cn('shrink-0', className)} role="img" aria-label={GHS_LABEL[code]}>
        <rect x="4.2" y="4.2" width="15.6" height="15.6" rx="1" transform="rotate(45 12 12)" fill="#fff" stroke="#D2231B" strokeWidth="1.8" />
        <Symbol code={code} />
      </svg>
    </Tip>
  );
}

export function Hazards({ codes, size = 20 }: { codes: string[]; size?: number }) {
  if (!codes?.length) return <span className="text-[12px] text-faint">—</span>;
  return (
    <span className="inline-flex items-center -space-x-0.5">
      {codes.map((c) => (
        <Hazard key={c} code={c} size={size} />
      ))}
    </span>
  );
}
