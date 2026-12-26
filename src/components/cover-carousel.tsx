"use client";

import { ArrowRight, ChevronDown, ChevronLeft, ChevronRight, Radio } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import styles from "./cover.module.css";

const slides = [
  {
    photo: "banner", first: "Todo el deporte", second: "en un solo lugar",
    description: "Fútbol, béisbol, baloncesto y mucho más. Disfruta tus eventos favoritos en vivo, desde cualquier pantalla.",
  },
  {
    photo: "baseball", first: "La pasión por", second: "la pelota",
    description: "Sigue cada entrada y guarda los juegos de tu equipo en tu lista para tenerlos siempre a mano.",
  },
  {
    photo: "futbol", first: "El fútbol se vive", second: "en cada jugada",
    description: "Del pitazo inicial al último gol. Consulta la cartelera en hora de Cuba y ajusta el video a tus datos.",
  },
];

/** Solo se solicita la imagen elegida. No hay temporizador ni video de fondo. */
export function CoverCarousel({ lite }: { lite: boolean }) {
  const [index, setIndex] = useState(0);
  const start = useRef<{ x: number; y: number } | null>(null);
  const slide = slides[index];
  const go = (step: number) => setIndex((i) => (i + step + slides.length) % slides.length);

  return (
    <section id="inicio" className={styles.cover} aria-label="Deportes en WANNT" aria-roledescription="carrusel"
      onTouchStart={(e) => { const p = e.touches[0]; start.current = { x: p.clientX, y: p.clientY }; }}
      onTouchEnd={(e) => {
        if (!start.current) return;
        const dx = e.changedTouches[0].clientX - start.current.x;
        const dy = e.changedTouches[0].clientY - start.current.y;
        if (Math.abs(dx) > 54 && Math.abs(dx) > Math.abs(dy) * 1.8) go(dx < 0 ? 1 : -1);
        start.current = null;
      }}>
      <div className={styles.art} aria-hidden>
        <picture key={slide.photo}>
          <source media="(max-width: 720px)" srcSet={`/images/wannt/${slide.photo}-sm.webp`} />
          {/* Recortes diferentes ya comprimidos, en lugar de enviar la foto de escritorio a un móvil. */}
          <img src={`/images/wannt/${slide.photo}${lite ? "-sm" : ""}.webp`} width={1880} height={895} fetchPriority="high" alt="" />
        </picture>
      </div>
      <div className={`wannt-width ${styles.inner}`}>
        <div className={styles.copy}>
          <p className={styles.kicker}><Radio strokeWidth={2.25} size={22} aria-hidden /> Streaming en vivo</p>
          <div aria-live="polite" aria-atomic="true">
            <h1 className={styles.title} key={index}>{slide.first}<span>{slide.second}</span></h1>
            <p className={styles.description}>{slide.description}</p>
          </div>
          <div className={styles.actions}>
            <Link href="/registro" prefetch={false} className="accent-button" aria-label="Crear cuenta gratis">
              Crear cuenta gratis <ArrowRight size={19} strokeWidth={2.4} aria-hidden />
            </Link>
            <a href="#planes" className={styles.secondary}>Ver planes <ChevronDown size={18} strokeWidth={2.3} aria-hidden /></a>
          </div>
        </div>
        <div className={styles.controls}>
          <div className={styles.pages}>
            {slides.map((item, i) => (
              <button type="button" key={item.photo} aria-label={`Portada ${i + 1}: ${item.first} ${item.second}`}
                aria-current={i === index ? "true" : undefined} onClick={() => setIndex(i)}><span /></button>
            ))}
          </div>
          <div className={styles.arrows}>
            <button type="button" onClick={() => go(-1)} aria-label="Portada anterior"><ChevronLeft size={22} /></button>
            <button type="button" onClick={() => go(1)} aria-label="Portada siguiente"><ChevronRight size={22} /></button>
          </div>
        </div>
      </div>
    </section>
  );
}
