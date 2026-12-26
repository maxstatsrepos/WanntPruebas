export type LineupRow = {
  title: string;
  sportId: string;
  time: string;
  streamUrl: string;
  isPremium: boolean;
};

type Sport = { id: string; name: string; slug: string };

const URL_PATTERN = /https?:\/\/[^\s|<>"]+/i;
const TIME_PATTERN = /(?:^|[\s,(])(\d{1,2})[:.](\d{2})(?:\s*([ap])\.?\s?m\b\.?)?/i;

const plain = (text: string) =>
  text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

function findTime(text: string) {
  const match = TIME_PATTERN.exec(text);
  if (!match) return null;
  let hour = Number(match[1]);
  const half = match[3]?.toLowerCase();
  if (Number(match[2]) > 59 || hour > 23 || (half && (hour < 1 || hour > 12))) return null;
  if (half === "p" && hour < 12) hour += 12;
  if (half === "a" && hour === 12) hour = 0;
  return { value: `${String(hour).padStart(2, "0")}:${match[2]}`, raw: match[0] };
}

/**
 * Entiende listas M3U (#EXTINF), celdas copiadas de Excel y líneas sueltas como
 * "8:00 pm | Título | Béisbol | https://… | premium", en cualquier orden.
 */
export function parseLineup(text: string, sports: Sport[], defaultSportId: string): LineupRow[] {
  const rows: LineupRow[] = [];
  let extTitle = "";

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith("#")) {
      if (/^#EXTINF/i.test(line)) {
        // El título va tras la primera coma que no esté dentro de comillas.
        extTitle = line.replace(/"[^"]*"/g, "").split(",").slice(1).join(",").trim();
      }
      continue;
    }

    const source = extTitle && URL_PATTERN.test(line) ? `${extTitle} | ${line}` : line;
    extTitle = "";
    const row: LineupRow = { title: "", sportId: defaultSportId, time: "", streamUrl: "", isPremium: false };
    row.streamUrl = URL_PATTERN.exec(source)?.[0] ?? "";
    const titles: string[] = [];
    for (let cell of source.replace(row.streamUrl || "\0", " ").split(/[|\t]/)) {
      const time = row.time ? null : findTime(cell);
      if (time) {
        row.time = time.value;
        cell = cell.replace(time.raw, " ");
      }
      cell = cell.replace(/\s+/g, " ").replace(/^[\s,;-]+|[\s,;-]+$/g, "");
      const key = plain(cell);
      const sport = sports.find((item) => plain(item.name) === key || item.slug === key);
      if (!key) continue;
      if (sport) row.sportId = sport.id;
      else if (key === "premium") row.isPremium = true;
      else if (key !== "gratis") titles.push(cell);
    }
    row.title = titles.join(" ").slice(0, 140);
    rows.push(row);
  }
  return rows;
}
