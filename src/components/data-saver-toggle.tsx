import { toggleDataSaverAction } from "@/actions/account";
import { Button } from "@/components/ui";

export function DataSaverToggle({ on }: { on: boolean }) {
  return (
    <form action={toggleDataSaverAction}>
      <Button type="submit" variant="secondary" small aria-pressed={on}>
        <span aria-hidden className={`size-2.5 rounded-full ${on ? "bg-cesped" : "border border-borde"}`} />
        Modo ahorro {on ? "activado" : "apagado"}
      </Button>
    </form>
  );
}
