import { ShieldCheck } from "lucide-react";

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-900 text-white shadow-sm">
        <ShieldCheck className="h-[18px] w-[18px]" strokeWidth={2.2} />
      </span>
      <span
        className={`font-semibold tracking-tight text-zinc-950 ${compact ? "hidden text-[15px] sm:inline" : "text-base"}`}
      >
        Cert Expire Notifier
      </span>
    </div>
  );
}
