import type {
  currencyEnum,
  eventStatusEnum,
  paymentMethodEnum,
  paymentStatusEnum,
  roleEnum,
  subscriptionStatusEnum,
} from "@/db/schema";

export type Role = (typeof roleEnum.enumValues)[number];
export type SubscriptionStatus = (typeof subscriptionStatusEnum.enumValues)[number];
export type PaymentStatus = (typeof paymentStatusEnum.enumValues)[number];
export type PaymentMethod = (typeof paymentMethodEnum.enumValues)[number];
export type EventStatus = (typeof eventStatusEnum.enumValues)[number];
export type Currency = (typeof currencyEnum.enumValues)[number];

export type PaymentMethodConfig = {
  method: PaymentMethod;
  label: string;
  currency: Currency;
  details: string;
  enabled: boolean;
};

export type CurrentUser = {
  id: string;
  name: string;
  email: string;
  whatsappNumber: string | null;
  createdAt: Date;
  /** Rol efectivo: "premium" solo si la suscripción sigue vigente ahora mismo. */
  role: Role;
  premiumUntil: Date | null;
  isAdmin: boolean;
  canWatchPremium: boolean;
};

export type EventListItem = {
  id: string;
  title: string;
  thumbnail: string | null;
  startTime: Date;
  status: EventStatus;
  isPremium: boolean;
  sportName: string;
  sportSlug: string;
};

export type FormState = {
  ok?: boolean;
  message?: string;
  errors?: Record<string, string>;
};

export type FormAction = (state: FormState, data: FormData) => Promise<FormState>;
