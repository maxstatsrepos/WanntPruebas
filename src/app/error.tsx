"use client";

import { Button, Wrap } from "@/components/ui";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <Wrap className="!max-w-xl">
      <h1 className="text-3xl">Algo falló de nuestro lado</h1>
      <p className="mb-6 mt-4 text-polvo">Puede ser la conexión. Espera unos segundos y prueba otra vez.</p>
      <Button type="button" onClick={reset}>Probar otra vez</Button>
    </Wrap>
  );
}
