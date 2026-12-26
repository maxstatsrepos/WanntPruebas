import { ArrowUp, MessageCircle, Plus } from "lucide-react";
import { redirect } from "next/navigation";
import { Brand } from "@/components/brand";
import { CoverCarousel } from "@/components/cover-carousel";
import { Devices } from "@/components/devices";
import { PlanGrid } from "@/components/plan-grid";
import { SiteHeader } from "@/components/site-header";
import { getCurrentUser } from "@/lib/auth";
import { isDataSaver } from "@/lib/data-saver";
import { listActivePlans } from "@/lib/plans";
import { getSettings } from "@/lib/settings";
import { whatsappLink } from "@/lib/whatsapp";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const user = await getCurrentUser();
  if (user) redirect(user.isAdmin ? "/admin" : "/hoy");
  const [plans, lite, settings] = await Promise.all([listActivePlans(), isDataSaver(), getSettings()]);
  const methods = settings.paymentMethods.filter((method) => method.enabled).map((method) => method.label);
  const questions = [
    ["¿Qué puedo ver con mi cuenta gratis?", "Con tu cuenta puedes ver los canales y eventos marcados como Gratis, consultar la cartelera y guardar tus favoritos. Para los demás necesitas una suscripción activa."],
    ["¿Cómo pago mi suscripción desde Cuba?", `Elige un plan en Mi suscripción. ${methods.length ? `Puedes pagar por ${new Intl.ListFormat("es", { type: "disjunction" }).format(methods)}.` : "Ahí verás las vías de pago disponibles."} Haz el pago por tu cuenta y manda la captura por WhatsApp junto con el código de la solicitud. También puedes subirla al sitio. Una persona verifica el pago antes de activar tu acceso.`],
    ["¿Cómo puedo gastar menos datos?", "En el menú de tu cuenta, activa Modo ahorro. Cargaremos menos imágenes y el reproductor elegirá la calidad más baja cuando la señal lo permita. El video no empieza hasta que toques reproducir."],
    ["¿Necesito instalar una aplicación?", "No. Usa el navegador de tu teléfono, tableta, computadora o Smart TV compatible con video en vivo. En Android y iPhone puedes añadir un acceso directo desde el navegador."],
    ["¿Hay renovación automática?", "No hacemos cobros automáticos. Si renuevas antes de que venza tu suscripción, sumamos los días al final del período que te queda."],
  ];
  return (
    <div className="public-home">
      <SiteHeader />
      <main>
        <CoverCarousel lite={lite} />
        <Devices />
        <section id="planes" className="wannt-width max-w-[1180px] pt-8 pb-16 lg:pt-[2.625rem] lg:pb-20">
          <h2 className="mb-7 text-center text-[2rem] font-[760] tracking-[-.045em] sm:mb-7 sm:text-[2.42rem]">Elige tu plan</h2>
          <PlanGrid plans={plans} />
        </section>
        <section id="preguntas" className="border-t border-white/[.065] bg-[#0e0e15] py-14 md:py-[4.5rem]">
          <div className="wannt-width max-w-[890px]">
            <h2 className="mb-8 text-center text-[1.85rem] font-[750] tracking-[-.04em] md:text-[2.25rem]">Preguntas frecuentes</h2>
            {questions.map(([question, answer]) => (
              <details className="group border-b border-raya" key={question}>
                <summary className="flex list-none items-center justify-between gap-5 py-[1.32rem] font-semibold text-[#f3f2f8] hover:text-numero sm:text-lg [&::-webkit-details-marker]:hidden">
                  {question}<Plus size={21} className="text-numero transition-transform group-open:rotate-45" aria-hidden />
                </summary>
                <p className="max-w-3xl pr-5 pb-6 leading-relaxed text-polvo">{answer}</p>
              </details>
            ))}
            {settings.whatsappNumber && (
              <a target="_blank" rel="noreferrer" className="mx-auto mt-8 flex w-fit items-center justify-center gap-2 py-2 font-semibold text-numero hover:text-white" href={whatsappLink(settings.whatsappNumber, "Hola, tengo una duda sobre WANNT by Agobe.")}>
                <MessageCircle size={20} aria-hidden /> Escríbenos por WhatsApp
              </a>
            )}
          </div>
        </section>
      </main>
      <footer className="wannt-width flex flex-wrap items-center justify-between gap-5 py-9 text-sm text-polvo sm:py-11">
        <Brand href="#inicio" />
        <span className="order-last w-full text-xs sm:order-none sm:w-auto">© {new Date().getFullYear()} WANNT by Agobe</span>
        <a className="flex min-h-10 items-center gap-2 hover:text-white" href="#inicio">Volver arriba<ArrowUp size={16} aria-hidden /></a>
      </footer>
    </div>
  );
}
