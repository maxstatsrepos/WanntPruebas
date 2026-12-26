import { asc } from "drizzle-orm";
import { savePlanAction } from "@/actions/admin";
import { ActionForm, Checkbox, Field, SubmitButton, TextArea } from "@/components/form";
import { Wrap } from "@/components/ui";
import { db } from "@/db";
import { plans } from "@/db/schema";
import { requireAdmin } from "@/lib/auth";

type Plan = typeof plans.$inferSelect;

export default async function AdminPlansPage() {
  await requireAdmin();
  const list = await db.select().from(plans).orderBy(asc(plans.durationDays), asc(plans.createdAt));
  return (
    <Wrap>
      <h1 className="text-3xl">Planes</h1>
      <p className="mt-3 max-w-prose text-polvo">
        Los precios nuevos valen para las próximas solicitudes. Si cambias la duración, se aplica también a las que estén pendientes al aprobarlas.
      </p>
      <div className="mt-6 grid items-start gap-4 md:grid-cols-2">
        {list.map((plan) => (
          <section key={plan.id} className="rounded-md bg-tablero p-5">
            <h2 className="mb-4 text-xl">{plan.name}</h2>
            <PlanForm plan={plan} />
          </section>
        ))}
        <section className="rounded-md border border-dashed border-borde p-5">
          <h2 className="mb-4 text-xl">Crear otro plan</h2>
          <PlanForm />
        </section>
      </div>
    </Wrap>
  );
}

function PlanForm({ plan }: { plan?: Plan }) {
  return (
    <ActionForm action={savePlanAction} resetOnSuccess={!plan}>
      {plan && <input type="hidden" name="id" value={plan.id} />}
      <Field label="Nombre" name="name" defaultValue={plan?.name} required />
      <div className="grid grid-cols-3 gap-3">
        <Field label="CUP" name="priceCup" type="number" min="0.01" step="0.01" defaultValue={plan?.priceCup} required />
        <Field label="USD" name="priceUsd" type="number" min="0.01" step="0.01" defaultValue={plan?.priceUsd} required />
        <Field label="Días" name="durationDays" type="number" min="1" step="1" defaultValue={plan?.durationDays} required />
      </div>
      <TextArea label="Descripción" name="description" rows={2} maxLength={300} defaultValue={plan?.description} />
      <Checkbox label="A la venta" name="isActive" defaultChecked={plan?.isActive ?? true} />
      <SubmitButton variant={plan ? "secondary" : "primary"} className="self-start">{plan ? "Guardar plan" : "Crear plan"}</SubmitButton>
    </ActionForm>
  );
}
