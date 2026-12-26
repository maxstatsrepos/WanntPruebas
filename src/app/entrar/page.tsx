import type { Metadata } from "next";
import { AccessPanel, type AccessParams } from "@/components/access-panel";

export const metadata: Metadata = { title: "Iniciar sesión" };

export default function LoginPage(props: AccessParams) {
  return <AccessPanel mode="login" {...props} />;
}
