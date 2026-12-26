import type { z } from "zod";
import type { FormState } from "@/types";

export function formError(error: z.ZodError): FormState {
  const errors: Record<string, string> = {};
  for (const issue of error.issues) errors[String(issue.path[0])] ??= issue.message;
  return { message: "Revisa los campos marcados.", errors };
}
