/** Deja solo números y agrega el 53 a los móviles cubanos de 8 dígitos. */
export function normalizeWhatsapp(raw: string) {
  const digits = raw.replace(/\D/g, "").replace(/^00/, "");
  return digits.length === 8 ? `53${digits}` : digits;
}

export const isValidWhatsapp = (digits: string) => /^\d{10,15}$/.test(digits);

export function whatsappLink(number: string, message: string) {
  return `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
}

/** Código corto que el usuario y el admin usan para referirse a una solicitud. */
export const subscriptionCode = (id: string) => id.slice(0, 8).toUpperCase();

export function proofMessage(input: {
  userName: string;
  email: string;
  subscriptionId: string;
  planName: string;
  amount: string;
  method: string;
}) {
  return [
    `Hola, soy ${input.userName}. Te mando el comprobante de mi suscripción a WANNT by Agobe.`,
    `Código: ${subscriptionCode(input.subscriptionId)}`,
    `Plan: ${input.planName}`,
    `Monto: ${input.amount} por ${input.method}`,
    `Cuenta: ${input.email}`,
  ].join("\n");
}
