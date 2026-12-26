"use client";

import { Menu, UserRound, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Brand } from "@/components/brand";

const links = [
  { id: "inicio", text: "Inicio" },
  { id: "planes", text: "Planes" },
  { id: "dispositivos", text: "Dispositivos" },
  { id: "preguntas", text: "Preguntas frecuentes" },
];

export function SiteHeader() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [current, setCurrent] = useState("inicio");

  useEffect(() => {
    const sections = links.map(({ id }) => document.getElementById(id)).filter((el) => el !== null);
    function onScroll() {
      let currentId = "inicio";
      let recent = -Infinity;
      for (const section of sections) {
        const y = section.getBoundingClientRect().top;
        if (y < 110 && y > recent) {
          currentId = section.id;
          recent = y;
        }
      }
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2) currentId = "preguntas";
      setCurrent(currentId);
    }
    function onEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setMenuOpen(false);
    }
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("keydown", onEscape);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("keydown", onEscape);
    };
  }, []);

  return (
    <header className="sticky top-0 z-40 border-b border-white/[.075] bg-[#09090ef7]">
      <div className="wannt-width flex h-[4.25rem] items-center justify-between gap-3 md:h-[4.75rem]">
        <Brand href="#inicio" />
        <nav className="hidden items-center gap-7 lg:flex xl:gap-10" aria-label="Principal">
          {links.map(({ id, text }) => (
            <a key={id} href={`#${id}`} aria-current={current === id ? "location" : undefined}
              className="relative py-3 text-[.93rem] font-[540] tracking-[-.015em] text-[#c3c2ce] transition-colors after:absolute after:inset-x-0 after:bottom-0 after:m-auto after:h-[3px] after:w-0 after:rounded-full after:bg-[#9759ff] after:transition-all hover:text-white aria-[current=location]:text-white aria-[current=location]:after:w-7">
              {text}
            </a>
          ))}
        </nav>
        <div className="flex items-center gap-2 sm:gap-4">
          <Link href="/entrar" prefetch={false} className="inline-flex min-h-10 items-center justify-center gap-2.5 whitespace-nowrap rounded-full border border-white/30 bg-white/[.035] px-4 text-[.84rem] font-semibold text-white transition-colors hover:border-white/70 hover:bg-white/10 sm:min-h-11 sm:px-[1.35rem] sm:text-[.915rem]">
            <UserRound size={18} strokeWidth={2} className="hidden min-[390px]:block" aria-hidden />
            Iniciar sesión
          </Link>
          <button type="button" aria-expanded={menuOpen} aria-controls="mobile-nav" aria-label={menuOpen ? "Cerrar menú" : "Abrir menú"}
            className="-mr-2 grid size-10 place-items-center lg:hidden" onClick={() => setMenuOpen(!menuOpen)}>
            {menuOpen ? <X /> : <Menu />}
          </button>
        </div>
      </div>
      {menuOpen && (
        <>
          <button className="absolute top-full left-0 h-dvh w-full bg-black/65 lg:hidden" aria-label="Cerrar navegación" onClick={() => setMenuOpen(false)} />
          <nav id="mobile-nav" aria-label="Secciones" className="absolute top-full left-0 flex w-full flex-col gap-2 rounded-b-2xl border-b border-raya bg-noche px-6 pt-2 pb-6 shadow-xl lg:hidden">
            {links.map(({ id, text }) => (
              <a key={id} href={`#${id}`} onClick={() => setMenuOpen(false)} className="border-b border-raya py-3 font-medium hover:text-numero">{text}</a>
            ))}
            <Link href="/registro" prefetch={false} className="accent-button mt-3 rounded-full py-3 text-center font-bold">Crear cuenta gratis</Link>
          </nav>
        </>
      )}
    </header>
  );
}
