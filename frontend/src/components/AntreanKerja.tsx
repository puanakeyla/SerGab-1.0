/** Chip antrean kerja, dipakai Dashboard (transaksi) dan daftar Pengolahan Gabah. */

/** Chip filter antrean, dengan jumlah supaya terlihat mana yang menumpuk tanpa perlu diklik. */
export function KerjaanChip({ label, jumlah, aktif, onClick }: { label: string; jumlah: number; aktif: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={aktif}
      className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${aktif ? 'border-primary bg-primary text-white' : 'border-border bg-white text-slate-600 hover:border-primary/40 hover:text-primary'}`}
    >
      {label}
      <span className={`rounded-full px-1.5 py-0.5 text-[0.65rem] ${aktif ? 'bg-white/20' : 'bg-surface'}`}>{jumlah}</span>
    </button>
  )
}
