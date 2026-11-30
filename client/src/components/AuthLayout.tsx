import { useId, type InputHTMLAttributes, type ReactNode } from "react";
import { AlertTriangle, CheckCircle2, Info, Loader2 } from "lucide-react";
import { Logo } from "./Logo";

interface AuthLayoutProps {
  title: string;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}

export function AuthLayout({ title, description, children, footer }: AuthLayoutProps) {
  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-zinc-50 px-4 py-12">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(rgb(24_24_27/0.07)_1px,transparent_1px)] [background-size:20px_20px] [mask-image:radial-gradient(ellipse_at_center,black_20%,transparent_70%)]"
      />
      <div className="relative w-full max-w-[380px]">
        <div className="mb-8 flex justify-center">
          <Logo />
        </div>
        <div className="card p-6 shadow-[0_1px_3px_rgb(0_0_0/0.05),0_8px_24px_-8px_rgb(0_0_0/0.08)] sm:p-7">
          <h1 className="text-lg font-semibold tracking-tight text-zinc-950">{title}</h1>
          {description ? <p className="mt-1 text-sm text-zinc-500">{description}</p> : null}
          <div className="mt-6">{children}</div>
        </div>
        {footer ? <p className="mt-6 text-center text-sm text-zinc-500">{footer}</p> : null}
      </div>
    </div>
  );
}

interface AuthFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  aside?: ReactNode;
}

export function AuthField({ label, aside, id, ...input }: AuthFieldProps) {
  const fieldId = useId();
  const inputId = id ?? fieldId;
  return (
    <div className="grid gap-1.5">
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={inputId} className="text-[13px] font-medium text-zinc-700">
          {label}
        </label>
        {aside}
      </div>
      <input
        {...input}
        id={inputId}
        className="field h-11 border-zinc-300 placeholder:text-zinc-500"
      />
    </div>
  );
}

type Tone = "error" | "success" | "info" | "pending";

const toneClass: Record<Tone, string> = {
  error: "border-rose-200 bg-rose-50 text-rose-700",
  success: "border-emerald-200 bg-emerald-50 text-emerald-800",
  info: "border-zinc-200 bg-zinc-50 text-zinc-700",
  pending: "border-zinc-200 bg-zinc-50 text-zinc-700",
};

const toneIcon: Record<Tone, ReactNode> = {
  error: <AlertTriangle className="mt-0.5 h-4 w-4 flex-none" />,
  success: <CheckCircle2 className="mt-0.5 h-4 w-4 flex-none" />,
  info: <Info className="mt-0.5 h-4 w-4 flex-none" />,
  pending: <Loader2 className="mt-0.5 h-4 w-4 flex-none animate-spin" />,
};

export function AuthAlert({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={`flex items-start gap-2 rounded-md border px-3 py-2.5 text-sm ${toneClass[tone]}`}
    >
      {toneIcon[tone]}
      <span>{children}</span>
    </div>
  );
}

export const authLinkClass =
  "font-medium text-zinc-900 underline-offset-4 hover:underline focus-visible:underline focus-visible:outline-none";
