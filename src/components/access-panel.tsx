import { ArrowLeft, ArrowRight } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { loginAction, registerAction } from "@/actions/account";
import { Brand } from "@/components/brand";
import { ActionForm, Field, SubmitButton } from "@/components/form";
import { getCurrentUser, safeReturnTo } from "@/lib/auth";
import { isDataSaver } from "@/lib/data-saver";
import { listActivePlans } from "@/lib/plans";
import { getSettings } from "@/lib/settings";
import { whatsappLink } from "@/lib/whatsapp";

export type AccessParams = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function AccessPanel({ mode, searchParams }: AccessParams & { mode: "login" | "signup" }) {
  const signup = mode === "signup";
  const [user, params, lite] = await Promise.all([getCurrentUser(), searchParams, isDataSaver()]);
  const returnTo = safeReturnTo(params.volver);
  if (user) redirect(returnTo === "/" ? (user.isAdmin ? "/admin" : "/hoy") : returnTo);
  const other = `${signup ? "/entrar" : "/registro"}${returnTo !== "/" ? `?volver=${encodeURIComponent(returnTo)}` : ""}`;
  const planId = returnTo.startsWith("/suscripcion?") && new URLSearchParams(returnTo.split("?")[1]).get("plan");
  const plan = planId ? (await listActivePlans()).find((p) => p.id === planId) : null;
  const whatsapp = !signup ? (await getSettings()).whatsappNumber : null;
  return (
    <main className="relative isolate flex min-h-dvh flex-col overflow-hidden bg-noche">
      {!lite && (
        <div aria-hidden className="absolute inset-0 -z-10 bg-[url('/images/wannt/banner-sm.webp')] bg-cover bg-[center_25%] md:bg-[url('/images/wannt/banner.webp')] md:bg-[70%_center] lg:bg-[60%_center]">
          <div className="absolute inset-0 bg-black/55 md:bg-[linear-gradient(90deg,#07070dfc,#090911e0_31%,#06060e3d_86%)]" />
          <div className="absolute inset-0 bg-[linear-gradient(180deg,#09090ef0,transparent_25%,#09090e22_70%,#09090e)]" />
        </div>
      )}
      <header className="wannt-width flex h-20 items-center justify-between gap-4">
        <Brand />
        <Link href="/" prefetch={false} className="flex min-h-10 items-center gap-2 text-sm font-semibold text-[#e5e3ef] hover:text-numero"><ArrowLeft size={17} aria-hidden /> Volver al inicio</Link>
      </header>
      <div className="wannt-width flex flex-1 items-center justify-center py-6 pb-[max(2rem,6vh)] md:justify-start lg:pl-[2%]">
        <section className="w-full max-w-[27.2rem] rounded-[1.4rem] border border-white/[.135] bg-[#111119f5] p-6 shadow-2xl shadow-black/40 sm:p-9">
          <h1 className="text-[1.85rem] font-[740] sm:text-[2.15rem]">{signup ? "Crear cuenta" : "Iniciar sesión"}</h1>
          <p className="mt-2.5 mb-6 text-[.92rem] leading-relaxed text-polvo">
            {plan ? <>Continúa con el plan <strong className="text-numero">{plan.name}</strong>. Solo pagas al confirmar tu solicitud.</> : signup ? "Es gratis. Solo pagas si eliges un plan Premium." : "Entra a WANNT con tu correo y contraseña."}
          </p>
          {!signup && params.clave === "nueva" && <p className="mb-4 text-sm text-cesped">La contraseña cambió. Entra de nuevo con la clave nueva.</p>}
          <ActionForm action={signup ? registerAction : loginAction} className="flex flex-col gap-[1.1rem]">
            <input type="hidden" name="volver" value={returnTo} />
            {signup && <Field label="Nombre" name="name" placeholder="Tu nombre" autoComplete="name" minLength={2} maxLength={80} required />}
            <Field label="Correo electrónico" name="email" placeholder="tu@correo.com" type="email" autoComplete={signup ? "email" : "username"} autoCapitalize="none" autoCorrect="off" spellCheck={false} inputMode="email" maxLength={200} required />
            {signup && <Field label="WhatsApp (opcional)" name="whatsapp" placeholder="+53" autoComplete="tel" inputMode="tel" type="tel" />}
            <Field label="Contraseña" name="password" type="password" placeholder={signup ? "Mínimo 8 caracteres" : "Tu contraseña"} autoComplete={signup ? "new-password" : "current-password"} minLength={signup ? 8 : undefined} required />
            {whatsapp && (
              <a href={whatsappLink(whatsapp, "Hola, necesito recuperar mi cuenta de WANNT by Agobe. Mi correo es: ")}
                target="_blank" rel="noreferrer" className="self-end text-sm font-medium text-numero hover:underline">¿Olvidaste tu contraseña?</a>
            )}
            <SubmitButton className="mt-1 rounded-full!" pendingText={signup ? "Creando tu cuenta…" : "Entrando…"}>
              {signup ? "Crear cuenta" : "Entrar"}<ArrowRight size={18} aria-hidden />
            </SubmitButton>
          </ActionForm>
          <p className="mt-6 border-t border-white/10 pt-5 text-center text-sm leading-relaxed text-polvo">
            {signup ? "¿Ya tienes cuenta? " : "¿No tienes cuenta? "}
            <Link href={other} replace prefetch={false} className="font-semibold text-numero hover:underline">{signup ? "Inicia sesión" : "Crear cuenta"}</Link>
          </p>
        </section>
      </div>
    </main>
  );
}
