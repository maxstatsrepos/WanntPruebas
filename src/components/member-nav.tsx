"use client";

import { CalendarDays, CircleUserRound, CreditCard, Gauge, LogOut, Menu, ShieldCheck, Tv, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef } from "react";
import { useFormStatus } from "react-dom";
import { logoutAction, toggleDataSaverAction } from "@/actions/account";
import { Brand } from "@/components/brand";
import { ROLE } from "@/lib/labels";
import type { Role } from "@/types";

const items = [
  { label: "Hoy", href: "/hoy", Icon: CalendarDays, matches: ["/hoy", "/eventos"] },
  { label: "Canales", href: "/canales", Icon: Tv, matches: ["/canales"] },
  { label: "Mi suscripción", href: "/suscripcion", Icon: CreditCard, matches: ["/suscripcion", "/planes"] },
  { label: "Mi cuenta", href: "/perfil", Icon: CircleUserRound, matches: ["/perfil"] },
];
const admin = { label: "Administración", href: "/admin", Icon: ShieldCheck, matches: ["/admin"] };

type Props = { name: string; role: Role; lite: boolean };

function SaverSwitch({ on }: { on: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" title="Reduce el uso de imágenes y la calidad del video" disabled={pending} role="switch" aria-checked={on}
      className="flex min-h-12 w-full items-center gap-3 rounded-xl px-3.5 text-left text-[.885rem] text-[#c2c0cf] hover:bg-white/5 hover:text-white disabled:opacity-60">
      <Gauge size={19} aria-hidden /> Modo ahorro
      <span className={`ml-auto flex h-[1.2rem] w-[2.12rem] shrink-0 items-center rounded-full p-[3px] ${on ? "bg-acento" : "bg-white/20"}`}>
        <span className={`block size-[.82rem] rounded-full bg-white ${on ? "ml-auto" : ""}`} />
      </span>
    </button>
  );
}

export function MemberNav({ name, role, lite }: Props) {
  const path = usePathname();
  const dialog = useRef<HTMLDialogElement>(null);
  const close = () => dialog.current?.close();
  const initials = name.split(/\s+/).slice(0, 2).map((part) => part.charAt(0)).join("").toUpperCase();
  const avatar = <span className="grid size-10 shrink-0 place-items-center rounded-full border border-white/10 bg-linear-to-br from-[#9857ff] to-[#502494] text-sm font-bold tracking-tight text-white">{initials}</span>;
  const nav = (
    <div className="flex min-h-full flex-col gap-10 px-4 py-7">
      <div className="flex items-center justify-between pl-3.5" onClick={close}>
        <Brand href="/hoy" />
        <button type="button" aria-label="Cerrar menú" className="grid size-10 place-items-center lg:hidden"><X size={22} /></button>
      </div>
      <nav aria-label="Tu panel" className="flex flex-col gap-2">
        {(role === "admin" ? [...items, admin] : items).map(({ label, href, Icon, matches }) => {
          const active = matches.some((page) => path === page || path.startsWith(`${page}/`));
          return (
            <Link key={href} prefetch={false} onClick={close} href={href} aria-current={active ? "page" : undefined}
              className={`flex min-h-[3.15rem] items-center gap-3.5 rounded-xl border px-3.5 text-[.952rem] font-[570] transition-colors ${active ? "border-[#8c4cff]/20 bg-linear-to-r from-[#8445ff]/30 to-[#8445ff]/10 text-white" : "border-transparent text-[#c0bfcd] hover:bg-white/5 hover:text-white"}`}>
              <Icon size={21} strokeWidth={1.9} className={active ? "text-[#b695ff]" : ""} aria-hidden />{label}
            </Link>
          );
        })}
      </nav>
      <div className="mt-auto flex flex-col gap-2">
        <form action={toggleDataSaverAction}><SaverSwitch on={lite} /></form>
        <div className="mx-1 flex items-center justify-between gap-1 border-t border-raya pt-5 pl-1">
          <Link onClick={close} className="flex min-w-0 items-center gap-3" href="/perfil" prefetch={false}>
            {avatar}
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold">{name}</span>
              <span className="mt-0.5 block text-xs font-medium text-numero">{ROLE[role].text}</span>
            </span>
          </Link>
          <form action={logoutAction}>
            <button className="grid size-10 place-items-center rounded-full text-polvo hover:bg-white/10 hover:text-white" type="submit" title="Cerrar sesión" aria-label="Cerrar sesión"><LogOut size={18} /></button>
          </form>
        </div>
      </div>
    </div>
  );
  return (
    <>
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[15.25rem] overflow-y-auto border-r border-raya bg-[#101017] lg:block">{nav}</aside>
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-raya bg-[#0e0e15f7] px-4 py-3 lg:hidden">
        <button type="button" className="grid size-10 place-items-center rounded-full hover:bg-white/10" aria-label="Abrir menú" aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}><Menu /></button>
        <Brand href="/hoy" />
        <Link href="/perfil" aria-label="Mi cuenta" prefetch={false}>{avatar}</Link>
      </header>
      <dialog ref={dialog} aria-label="Menú de WANNT" className="fixed inset-y-0 left-0 m-0 h-dvh max-h-dvh w-[min(19rem,90vw)] max-w-[90vw] overflow-y-auto border-r border-raya bg-[#101017] p-0 text-tiza"
        onClick={(event) => { if (event.target === event.currentTarget) close(); }}>
        {nav}
      </dialog>
    </>
  );
}
