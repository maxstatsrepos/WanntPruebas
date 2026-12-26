import { ArrowRight, Check, CirclePlay, Crown, Zap } from "lucide-react";
import Link from "next/link";
import { subscribeAction } from "@/actions/subscription";
import { ActionForm, SubmitButton } from "@/components/form";
import { buttonClass } from "@/components/ui";
import { formatMoney } from "@/lib/format";
import type { Plan } from "@/lib/plans";

const freeFeatures = ["Eventos y canales gratuitos", "Cartelera en hora de Cuba", "Favoritos y modo ahorro"];
const paidFeatures = ["Todos los eventos y canales", "Control del consumo de datos", "Sin renovación automática"];

type Props = {
  plans: Plan[];
  member?: boolean;
  selected?: string;
};

export function PlanGrid({ plans, member = false, selected }: Props) {
  const monthly = plans.find((p) => p.durationDays === 30) ?? plans[0];
  const highlighted = plans.find((p) => p.id === selected) ?? monthly;
  const cards = member ? plans : [null, ...plans];
  return (
    <div className="grid w-full grid-cols-[repeat(auto-fit,minmax(min(100%,18rem),1fr))] gap-5">
      {cards.map((plan) => {
        const featured = plan && plan === highlighted;
        const Icon = !plan ? CirclePlay : plan.durationDays <= 31 ? Zap : Crown;
        const cta = `${buttonClass(featured ? "primary" : "secondary")} w-full rounded-full!`;
        const name = plan?.name ?? "Gratis";
        return (
          <article key={plan?.id || "gratis"} className={`relative flex min-w-0 flex-col rounded-[1.15rem] border p-6 sm:p-7 xl:p-8 ${
            featured ? "border-[#8b51ff] bg-linear-to-b from-[#281a49] via-[#1b162c] to-[#15121f] shadow-[0_0_38px_#7629ff12]" : "border-white/[.105] bg-[#13131b]"
          }`}>
            <div className="flex min-h-8 flex-wrap items-center justify-between gap-3">
              <h3 className="flex min-w-0 items-center gap-2.5 text-[1.34rem] font-[670] tracking-tight">
                <Icon size={24} className={featured ? "text-[#ad85ff]" : "text-[#bebbd1]"} strokeWidth={1.95} aria-hidden />
                <span className="min-w-0">{name}</span>
              </h3>
              {featured && (
                <span className="rounded-full bg-[#8342f7] px-3 py-1.5 text-[.64rem] font-bold tracking-[.055em] text-white uppercase">
                  {selected === plan.id ? "Tu elección" : "Recomendado"}
                </span>
              )}
            </div>
            <p className="mt-5 flex flex-wrap items-baseline gap-x-2 gap-y-1">
              <span className="text-[2.65rem] leading-tight font-bold tracking-[-.055em]">
                {new Intl.NumberFormat("es-CU", { maximumFractionDigits: 2 }).format(plan?.priceCup ?? 0)}
              </span>
              <span className="text-lg font-semibold">CUP</span>
              {plan && <span className="text-[.95rem] font-medium text-[#c1bed0]">o {formatMoney(plan.priceUsd, "USD")}</span>}
            </p>
            <p className="mt-1 text-sm font-medium text-polvo">{plan ? `${plan.durationDays} ${plan.durationDays === 1 ? "día" : "días"} de acceso` : "Sin límite de tiempo"}</p>
            <p className="mt-4 min-h-11 text-[.93rem] leading-relaxed text-[#c8c7d5]">
              {plan ? plan.description : "Crea tu cuenta y disfruta las transmisiones de acceso libre."}
            </p>
            <ul className="mt-5 mb-7 flex flex-col gap-3 border-t border-white/10 pt-5 text-[.91rem] text-[#e3e2eb]">
              {(plan ? paidFeatures : freeFeatures).map((item) => <li key={item} className="flex gap-2.5"><Check className="mt-px text-numero" size={18} strokeWidth={2.3} aria-hidden />{item}</li>)}
            </ul>
            <div className="mt-auto">
              {!member || !plan ? (
                <Link href={plan ? `/registro?volver=${encodeURIComponent(`/suscripcion?plan=${plan.id}`)}` : "/registro"}
                  prefetch={false} className={cta} aria-label={plan ? `Elegir plan ${plan.name}` : "Crear mi cuenta gratis"}>
                  {plan ? "Elegir plan" : "Crear cuenta gratis"} <ArrowRight size={17} aria-hidden />
                </Link>
              ) : (
                <ActionForm action={subscribeAction} className="flex flex-col gap-2">
                  <input type="hidden" name="planId" value={plan.id} />
                  <SubmitButton variant={featured ? "primary" : "secondary"} className="w-full rounded-full!" pendingText="Preparando el pago…">
                    Suscribirme <ArrowRight size={17} aria-hidden />
                  </SubmitButton>
                </ActionForm>
              )}
            </div>
          </article>
        );
      })}
    </div>
  );
}
