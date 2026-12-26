import { saveSettingsAction } from "@/actions/admin";
import { ActionForm, Checkbox, Field, Select, SubmitButton, TextArea } from "@/components/form";
import { Wrap } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { PAYMENT_METHOD } from "@/lib/labels";
import { getSettings } from "@/lib/settings";

export default async function SettingsPage() {
  await requireAdmin();
  const { whatsappNumber, paymentMethods } = await getSettings();
  return (
    <Wrap className="!max-w-4xl">
      <h1 className="text-3xl">Configuración</h1>
      <ActionForm action={saveSettingsAction} className="mt-6 flex flex-col gap-8">
        <Field
          label="WhatsApp donde llegan los comprobantes"
          name="whatsapp"
          type="tel"
          defaultValue={whatsappNumber}
          hint="Si es un móvil cubano basta con los 8 dígitos. Si es de otro país, ponlo con el código."
          className="max-w-md"
        />
        <div>
          <h2 className="text-xl">Vías de pago</h2>
          <p className="mb-4 mt-2 text-polvo">Lo que escribas en los datos es exactamente lo que ve el usuario al pagar.</p>
          <div className="grid items-start gap-4 md:grid-cols-2">
            {paymentMethods.map((method) => (
              <fieldset key={method.method} className="flex flex-col gap-4 rounded-md bg-tablero p-5">
                <legend className="float-left font-display text-lg font-bold">{PAYMENT_METHOD[method.method]}</legend>
                <Checkbox label="Disponible" name={`${method.method}.enabled`} defaultChecked={method.enabled} />
                <div className="grid grid-cols-[1fr_6.5rem] gap-3">
                  <Field label="Nombre visible" name={`${method.method}.label`} defaultValue={method.label} maxLength={60} />
                  <Select label="Moneda" name={`${method.method}.currency`} defaultValue={method.currency}>
                    <option>CUP</option>
                    <option>USD</option>
                  </Select>
                </div>
                <TextArea label="Datos para pagar" name={`${method.method}.details`} defaultValue={method.details} rows={4} maxLength={1000} />
              </fieldset>
            ))}
          </div>
        </div>
        <SubmitButton pendingText="Guardando…" className="self-start">Guardar configuración</SubmitButton>
      </ActionForm>
    </Wrap>
  );
}
