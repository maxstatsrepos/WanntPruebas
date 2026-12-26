import type { Metadata } from "next";
import { AccessPanel, type AccessParams } from "@/components/access-panel";

export const metadata: Metadata = { title: "Crear cuenta" };

export default function SignupPage(props: AccessParams) {
  return <AccessPanel mode="signup" {...props} />;
}
