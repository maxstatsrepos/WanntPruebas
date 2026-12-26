import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import type { ReactNode } from "react";
import { MemberNav } from "@/components/member-nav";
import { getCurrentUser } from "@/lib/auth";
import { isDataSaver } from "@/lib/data-saver";
import { siteName, siteUrl } from "@/lib/site";
import "./globals.css";

const inter = localFont({ src: "./fonts/inter.woff2", weight: "100 900", variable: "--font-inter", display: "swap" });
const anton = localFont({ src: "./fonts/anton.woff2", weight: "400", variable: "--font-anton", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  applicationName: siteName,
  appleWebApp: { capable: true, title: "WANNT", statusBarStyle: "black" },
  title: { default: `${siteName} | Deportes en vivo`, template: `%s | ${siteName}` },
  description: "Mira deportes en vivo y canales desde Cuba. Acceso gratis o Premium, programación en hora de Cuba y suscripciones por WhatsApp.",
  openGraph: { type: "website", locale: "es_CU", siteName, images: ["/images/wannt/banner.webp"] },
};

export const viewport: Viewport = { themeColor: "#09090e", colorScheme: "dark" };

export default async function RootLayout({ children }: { children: ReactNode }) {
  const [user, lite] = await Promise.all([getCurrentUser(), isDataSaver()]);
  return (
    <html lang="es-CU" className={`${inter.variable} ${anton.variable}`}>
      <body className="min-h-dvh bg-noche text-tiza antialiased">
        {user ? (
          <>
            <MemberNav name={user.name} role={user.role} lite={lite} />
            <div className="min-w-0 lg:ml-[15.25rem]">{children}</div>
          </>
        ) : children}
      </body>
    </html>
  );
}
