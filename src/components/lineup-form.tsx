"use client";

import { useState } from "react";
import { saveLineupAction } from "@/actions/admin";
import { ActionForm, Field, Select, SubmitButton } from "@/components/form";
import { StreamTester } from "@/components/stream-tester";
import { Button, Empty } from "@/components/ui";
import { parseLineup, type LineupRow } from "@/lib/lineup";

type Props = { sports: { id: string; name: string; slug: string }[]; today: string };
type Row = LineupRow & { key: number };

const EXAMPLE = `8:00 pm | Industriales vs. Santiago | Béisbol | https://servidor.com/juego1.m3u8
9:30 pm | Semifinales de boxeo | Boxeo | https://servidor.com/boxeo.m3u8 | premium`;

export function LineupForm({ sports, today }: Props) {
  const [text, setText] = useState("");
  const [sportId, setSportId] = useState(sports[0]?.id ?? "");
  const [rows, setRows] = useState<Row[]>([]);
  const [message, setMessage] = useState("");

  function add(items: LineupRow[]) {
    setRows((current) => {
      const next = current.reduce((max, row) => Math.max(max, row.key), 0) + 1;
      return [...current, ...items.map((item, index) => ({ ...item, key: next + index }))];
    });
  }
  function read(source: string) {
    const items = parseLineup(source, sports, sportId);
    if (items.length === 0) return setMessage("No encontramos eventos en ese texto.");
    add(items);
    setText("");
    setMessage(`${items.length === 1 ? "Se agregó 1 evento" : `Se agregaron ${items.length} eventos`} abajo. Revísalos antes de publicar.`);
  }
  const update = (key: number, change: Partial<LineupRow>) =>
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...change } : row)));

  return (
    <div className="mt-8 flex flex-col gap-12">
      <section className="grid items-start gap-6 lg:grid-cols-[2fr_1fr]">
        <div>
          <label htmlFor="lista" className="text-xl font-bold">1. Pega tu lista</label>
          <p id="lista-nota" className="mb-3 mt-1 text-polvo">
            Un evento por línea, separado con barras o copiado de Excel. También sirve una lista M3U completa.
          </p>
          <textarea
            id="lista"
            aria-describedby="lista-nota"
            rows={7}
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder={EXAMPLE}
            spellCheck={false}
            className="campo text-sm!"
          />
          <div className="mt-3 flex flex-wrap gap-2">
            <Button type="button" disabled={!text.trim()} onClick={() => read(text)}>Leer la lista</Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => add([{ title: "", sportId, time: "", streamUrl: "", isPremium: false }])}
            >
              Agregar uno a mano
            </Button>
          </div>
          <p role="status" className="mt-3 text-sm font-semibold empty:hidden">{message}</p>
        </div>
        <div className="flex flex-col gap-5">
          <label className="flex flex-col gap-1.5 text-sm font-semibold">
            Deporte cuando la línea no lo diga
            <select className="campo" value={sportId} onChange={(event) => setSportId(event.target.value)}>
              {sports.map((sport) => <option key={sport.id} value={sport.id}>{sport.name}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-semibold">
            O abre un archivo .m3u o .txt
            <input
              type="file"
              accept=".m3u,.m3u8,.txt,.csv,text/plain"
              className="campo text-sm!"
              onChange={async (event) => {
                const input = event.currentTarget;
                const file = input.files?.[0];
                if (!file) return;
                if (file.size > 500_000) setMessage("Ese archivo es muy grande. Pega solo los eventos de hoy.");
                else setText(await file.text());
                input.value = "";
              }}
            />
          </label>
        </div>
      </section>

      <section>
        <h2 className="mb-4 text-xl">2. Revisa y publica</h2>
        {rows.length === 0 ? (
          <Empty>Aquí van a salir los eventos de tu lista para que los revises.</Empty>
        ) : (
          <ActionForm action={saveLineupAction} className="flex flex-col gap-5">
            <input
              type="hidden"
              name="rows"
              value={JSON.stringify(rows.map((row) => ({ title: row.title, sportId: row.sportId, time: row.time, streamUrl: row.streamUrl, isPremium: row.isPremium })))}
            />
            <div className="grid gap-4 sm:grid-cols-2 lg:max-w-xl">
              <Field label="Día (hora de Cuba)" name="date" type="date" defaultValue={today} required />
              <Select label="Duración" name="hours" defaultValue="4" hint="Al cumplirse pasan solos a finalizados.">
                {[2, 3, 4, 5, 6, 8].map((hours) => <option key={hours} value={hours}>{hours} horas</option>)}
                <option value="0">Los finalizo yo</option>
              </Select>
            </div>
            <ol className="flex flex-col gap-3">
              {rows.map((row, index) => (
                <li key={row.key} className="grid gap-3 rounded-lg bg-tablero p-4 sm:grid-cols-[8.5rem_1fr_11rem]">
                  <label className="flex flex-col gap-1 text-sm font-semibold">
                    Hora
                    <input type="time" required className="campo" value={row.time} onChange={(event) => update(row.key, { time: event.target.value })} />
                  </label>
                  <label className="flex flex-col gap-1 text-sm font-semibold">
                    Título
                    <input required minLength={3} maxLength={140} className="campo" value={row.title} onChange={(event) => update(row.key, { title: event.target.value })} />
                  </label>
                  <label className="flex flex-col gap-1 text-sm font-semibold">
                    Deporte
                    <select className="campo" value={row.sportId} onChange={(event) => update(row.key, { sportId: event.target.value })}>
                      {sports.map((sport) => <option key={sport.id} value={sport.id}>{sport.name}</option>)}
                    </select>
                  </label>
                  <label className="flex flex-col gap-1 text-sm font-semibold sm:col-span-3">
                    Enlace m3u8
                    <input type="url" className="campo" value={row.streamUrl} onChange={(event) => update(row.key, { streamUrl: event.target.value.trim() })} />
                    {/^http:/i.test(row.streamUrl) && (
                      <span className="text-aviso">Es http:// y los navegadores lo van a bloquear. Hace falta la versión https://.</span>
                    )}
                    {!row.streamUrl && <span className="font-normal text-polvo">Sin enlace no puede salir en vivo. Puedes ponerlo después.</span>}
                  </label>
                  <div className="flex flex-wrap items-center gap-3 sm:col-span-3">
                    <label className="mr-auto flex min-h-11 cursor-pointer items-center gap-3 font-semibold">
                      <input type="checkbox" className="size-5 accent-numero" checked={row.isPremium} onChange={(event) => update(row.key, { isPremium: event.target.checked })} />
                      Premium
                    </label>
                    <StreamTester
                      url={row.streamUrl}
                      sourceUrl={
                        row.streamUrl && !/\.m3u8(?:$|[?#])|\/m3u8(?:$|[/?#])/i.test(row.streamUrl)
                          ? row.streamUrl
                          : undefined
                      }
                    />
                    <Button type="button" variant="danger" small aria-label={`Quitar evento ${index + 1}`} onClick={() => setRows((current) => current.filter((item) => item.key !== row.key))}>
                      Quitar
                    </Button>
                  </div>
                </li>
              ))}
            </ol>
            <SubmitButton pendingText="Publicando…" className="self-start">
              {rows.length === 1 ? "Publicar 1 evento" : `Publicar ${rows.length} eventos`}
            </SubmitButton>
          </ActionForm>
        )}
      </section>
    </div>
  );
}
