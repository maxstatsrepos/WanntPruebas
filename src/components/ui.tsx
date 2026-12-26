import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

const VARIANTS = {
  primary: "accent-button",
  secondary: "border border-white/20 bg-white/[.025] text-tiza hover:border-white/50 hover:bg-white/[.065]",
  danger: "border border-aviso/40 text-aviso hover:bg-arcilla hover:border-arcilla hover:text-white",
};
export type ButtonVariant = keyof typeof VARIANTS;

export function buttonClass(variant: ButtonVariant = "primary", small = false) {
  const size = small ? "min-h-10 rounded-lg px-3.5 text-sm" : "min-h-12 rounded-xl px-5 text-[.95rem]";
  return `inline-flex items-center justify-center gap-2.5 text-center font-semibold transition-[filter,background-color,color,border-color] disabled:opacity-55 ${size} ${VARIANTS[variant]}`;
}

type Look = { variant?: ButtonVariant; small?: boolean };

export function Button({ variant, small, className = "", ...props }: ComponentProps<"button"> & Look) {
  return <button {...props} className={`${buttonClass(variant, small)} ${className}`} />;
}

export function ButtonLink({ variant, small, className = "", ...props }: ComponentProps<typeof Link> & Look) {
  return <Link prefetch={false} {...props} className={`${buttonClass(variant, small)} ${className}`} />;
}

const TONES = {
  live: "bg-arcilla text-white",
  gold: "bg-oro/10 text-oro",
  ok: "bg-cesped/10 text-cesped",
  muted: "bg-raya text-tiza",
  bad: "bg-arcilla/20 text-aviso",
};

export function Badge({ tone, children }: { tone: keyof typeof TONES; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-bold ${TONES[tone]}`}>
      {tone === "live" && <span aria-hidden className="size-1.5 animate-vivo rounded-full bg-white" />}
      {children}
    </span>
  );
}

export function Notice({ tone = "gold", children }: { tone?: "gold" | "bad" | "ok"; children: ReactNode }) {
  return <div className={`rounded-xl px-4 py-3 text-sm leading-relaxed ${TONES[tone]}`}>{children}</div>;
}

export function Empty({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-4 rounded-2xl border border-raya bg-tablero/70 px-5 py-6 text-polvo">
      <p>{children}</p>
      {action}
    </div>
  );
}

export function Wrap({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <main className={`mx-auto w-full max-w-7xl px-5 pt-7 pb-20 sm:px-7 lg:pt-10 xl:px-10 ${className}`}>{children}</main>;
}
