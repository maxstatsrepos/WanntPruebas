import Image from "next/image";

const WITH_POSTER = new Set(["beisbol", "boxeo", "futbol", "voleibol", "baloncesto", "atletismo"]);

export function thumbSource(thumbnail: string | null, sportSlug: string) {
  return thumbnail ?? (WITH_POSTER.has(sportSlug) ? `/images/fotos/${sportSlug}.webp` : null);
}

/** Portada 16:9. En modo ahorro no se pide ninguna imagen. */
export function Thumb({
  thumbnail,
  sportSlug,
  sportName,
  dataSaver,
  sizes,
  eager = false,
}: {
  thumbnail: string | null;
  sportSlug: string;
  sportName: string;
  dataSaver: boolean;
  sizes: string;
  eager?: boolean;
}) {
  const src = thumbSource(thumbnail, sportSlug);
  if (dataSaver || !src) {
    return (
      <div className="grid aspect-video w-full place-items-center bg-linear-to-br from-[#392463] via-[#201831] to-[#13131a] px-4 text-center font-display text-xl font-bold wrap-anywhere text-tiza">
        {sportName}
      </div>
    );
  }
  if (src.startsWith("/")) {
    return (
      <Image
        src={src}
        alt=""
        width={960}
        height={540}
        sizes={sizes}
        quality={75}
        loading={eager ? "eager" : "lazy"}
        className="aspect-video w-full object-cover"
      />
    );
  }
  return (
    // Portada externa puesta por el admin: se carga directo, sin pasar por nuestro optimizador.
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" width={960} height={540} loading={eager ? "eager" : "lazy"} decoding="async" className="aspect-video w-full object-cover" />
  );
}
