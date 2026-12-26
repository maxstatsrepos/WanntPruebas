import Link from "next/link";

/** Logotipo vectorial a medida. No depende de que se haya cargado la fuente. */
export function Brand({ href = "/", className = "" }: { href?: string; className?: string }) {
  return (
    <Link className={`wannt-brand ${className}`} href={href} aria-label="WANNT by Agobe">
      <svg viewBox="0 0 183 30" fill="currentColor" role="img" aria-label="WANNT" focusable="false">
        <g transform="translate(6 0) skewX(-11)">
          <path fill="#985cff" d="M0 0h11l2.8 18.1L20 0h9.6l3.9 18.1L39 0h10.8L38.1 30H26.8l-3.5-15.5L18 30H6.6Z" />
          <path fillRule="evenodd" d="M39.6 30 54.4 0H67l11.6 30H67.2l-1.6-5H53.1l-2.3 5Zm16.8-11.8h7L60.5 9Z" />
          <path d="M80 30V0h10.4l12.2 15.6V0h10.2v30h-10.3L90.2 14.6V30ZM116 30V0h10.4l12.2 15.6V0h10.2v30h-10.3l-12.3-15.4V30ZM151.5 0H177v8.6h-7.4V30h-10.7V8.6h-7.4Z" />
        </g>
      </svg>
      <span><span>by</span> Agobe</span>
    </Link>
  );
}
