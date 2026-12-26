import { LineupForm } from "@/components/lineup-form";
import { Wrap } from "@/components/ui";
import { requireAdmin } from "@/lib/auth";
import { listSports } from "@/lib/events";
import { toHavanaInput } from "@/lib/format";

export default async function LineupPage() {
  await requireAdmin();
  return (
    <Wrap>
      <h1 className="text-3xl">Cargar la jornada</h1>
      <p className="mt-3 max-w-prose text-polvo">
        Publica todos los eventos del día de una vez. Cada uno sale en vivo solo cuando llega su hora.
      </p>
      <LineupForm sports={await listSports()} today={toHavanaInput(new Date()).slice(0, 10)} />
    </Wrap>
  );
}
