'use client';
import { QRCodeSVG } from 'qrcode.react';
import { Printer } from '@phosphor-icons/react';
import { Modal } from '@/components/ui/overlay';
import { Button } from '@/components/ui/button';
import { LogoMark } from '@/components/brand/logo';

/** A printable specimen-style label: QR + human-readable code. Scanning opens the item in Labo. */
export function QrLabel({ open, onOpenChange, code, title, subtitle }: { open: boolean; onOpenChange: (v: boolean) => void; code: string; title: string; subtitle?: string }) {
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title="QR label"
      description="Print and stick it on the item. Anyone in the lab can scan it from /scan."
      footer={
        <Button variant="primary" onClick={() => window.print()}>
          <Printer className="size-4" /> Print label
        </Button>
      }
    >
      <div className="print-area grid place-items-center py-2">
        <div className="flex w-[300px] items-center gap-4 rounded-md border-2 border-dashed border-line-2 bg-white p-4 text-[#14151a]">
          <QRCodeSVG value={code} size={104} level="M" marginSize={0} />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[10px] font-medium uppercase tracking-[0.12em] text-[#6b6a65]">
              <LogoMark className="size-3.5" /> Labo
            </div>
            <div className="mt-1.5 text-[13px] font-semibold leading-tight">{title}</div>
            {subtitle && <div className="mt-0.5 text-[11px] text-[#6b6a65]">{subtitle}</div>}
            <div className="mt-2 font-mono text-[13px] tracking-tight">{code}</div>
          </div>
        </div>
      </div>
    </Modal>
  );
}
