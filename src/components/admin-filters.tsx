import { Button } from "@/components/ui";

/** Filtros por GET: funcionan sin JavaScript y se pueden guardar como enlace. */
export function AdminFilters({
  query,
  placeholder,
  status,
  options,
}: {
  query?: string;
  placeholder?: string;
  status?: string;
  options?: [value: string, label: string][];
}) {
  return (
    <form className="mt-6 flex flex-wrap gap-2">
      {placeholder && (
        <input type="search" name="q" defaultValue={query} placeholder={placeholder} aria-label={placeholder} className="campo sm:!w-72" />
      )}
      {options && (
        <select key={status} name="estado" defaultValue={status} aria-label="Estado" className="campo !w-auto">
          {options.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      )}
      <Button type="submit" variant="secondary" small className="!min-h-11">{placeholder ? "Buscar" : "Filtrar"}</Button>
    </form>
  );
}
