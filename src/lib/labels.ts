import type { EventStatus, PaymentMethod, PaymentStatus, Role, SubscriptionStatus } from "@/types";

type Tone = "live" | "gold" | "ok" | "muted" | "bad";
type Label = { text: string; tone: Tone };

export const EVENT_STATUS: Record<EventStatus, Label> = {
  live: { text: "En vivo", tone: "live" },
  upcoming: { text: "Próximo", tone: "gold" },
  ended: { text: "Finalizado", tone: "muted" },
};

export const SUBSCRIPTION_STATUS: Record<SubscriptionStatus, Label> = {
  pending: { text: "Pendiente de verificación", tone: "gold" },
  active: { text: "Activa", tone: "ok" },
  expired: { text: "Vencida", tone: "muted" },
  rejected: { text: "Rechazada", tone: "bad" },
};

export const PAYMENT_STATUS: Record<PaymentStatus, Label> = {
  pending: { text: "Por verificar", tone: "gold" },
  verified: { text: "Verificado", tone: "ok" },
  rejected: { text: "Rechazado", tone: "bad" },
};

export const PAYMENT_METHOD: Record<PaymentMethod, string> = {
  transferencia: "Transferencia bancaria",
  zelle: "Zelle",
  saldo_movil: "Saldo móvil",
  otro: "Otra vía",
};

export const ROLE: Record<Role, Label> = {
  user: { text: "Gratis", tone: "muted" },
  premium: { text: "Premium", tone: "gold" },
  admin: { text: "Admin", tone: "ok" },
};
