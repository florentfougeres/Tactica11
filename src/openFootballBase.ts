// Club squads from OpenFootballBase (https://github.com/florentfougeres/OpenFootballBase-Data):
// Parquet files built from Wikipedia/Wikidata, published on the project's
// GitHub Pages site (CORS open). One `squad` file per season (~1 Mo, ZSTD),
// read whole in the browser with hyparquet — loaded on demand so the main
// bundle doesn't carry the Parquet reader.
import type { ImportedPlayer } from "./csv";
import type { PlayerPosition } from "./types";

export const OFB_BASE = "https://florentfougeres.github.io/OpenFootballBase/data/";
export const OFB_SITE = "https://florentfougeres.github.io/OpenFootballBase/";

export interface OfbSquadRow {
  club: string; // English Wikipedia title of the club, e.g. "Olympique de Marseille"
  competition: string; // league code, e.g. "FRA-L1"
  player: string;
  number?: number;
  position?: "GK" | "DF" | "MF" | "FW";
  nationality?: string;
}

export interface OfbClub {
  club: string;
  competition: string;
  players: OfbSquadRow[];
}

export interface OfbSeason {
  label: string; // "2025/26"
  squadPath: string;
}

interface Manifest {
  seasons: Record<string, { files: { squad?: { path: string; rows: number } } }>;
  tables: Record<string, { path: string }>;
}

let manifestP: Promise<Manifest> | null = null;
const squadsP = new Map<string, Promise<OfbClub[]>>();
let compsP: Promise<Map<string, string>> | null = null;

async function fetchOk(url: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(url, init);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res;
}

// A failed load is forgotten so the next attempt (back online…) retries.
function remember<T>(p: Promise<T>, forget: () => void): Promise<T> {
  p.catch(forget);
  return p;
}

function loadManifest(): Promise<Manifest> {
  // Revalidated: file names carry a content hash, a stale manifest would point
  // at files a new release removed.
  manifestP ??= remember(
    fetchOk(OFB_BASE + "manifest.json", { cache: "no-cache" }).then((r) => r.json()),
    () => (manifestP = null),
  );
  return manifestP;
}

/** Seasons that have squads, most recent first. */
export async function loadSeasons(): Promise<OfbSeason[]> {
  const m = await loadManifest();
  return Object.entries(m.seasons)
    .filter(([, s]) => s.files.squad && s.files.squad.rows > 0)
    .map(([label, s]) => ({ label, squadPath: s.files.squad!.path }))
    .sort((a, b) => b.label.localeCompare(a.label));
}

async function readParquet(path: string, columns: string[]): Promise<Record<string, unknown>[]> {
  const [{ parquetReadObjects }, { decompress }, buf] = await Promise.all([
    import("hyparquet"),
    import("fzstd"),
    fetchOk(OFB_BASE + path).then((r) => r.arrayBuffer()),
  ]);
  return parquetReadObjects({
    file: buf,
    columns,
    compressors: { ZSTD: (input, outputLength) => decompress(input, new Uint8Array(outputLength)) },
  });
}

const str = (v: unknown): string | undefined =>
  typeof v === "string" && v.trim() ? v.trim() : undefined;

const POSITIONS = new Set(["GK", "DF", "MF", "FW"]);

/** Every squad of a season, grouped by club (players by shirt number). */
export function loadSquads(season: OfbSeason): Promise<OfbClub[]> {
  let p = squadsP.get(season.label);
  if (!p) {
    p = remember(
      readParquet(season.squadPath, ["club", "competition", "player", "shirt_number", "position", "nationality", "stint"]).then(
        groupByClub,
      ),
      () => squadsP.delete(season.label),
    );
    squadsP.set(season.label, p);
  }
  return p;
}

export function groupByClub(rows: Record<string, unknown>[]): OfbClub[] {
  const byKey = new Map<string, OfbClub>();
  for (const r of rows) {
    const club = str(r.club);
    const player = str(r.player);
    // A player who left mid-season is also listed at his new club.
    if (!club || !player || r.stint === "left_mid") continue;
    const competition = str(r.competition) ?? "";
    const key = `${club}\u0000${competition}`;
    let c = byKey.get(key);
    if (!c) byKey.set(key, (c = { club, competition, players: [] }));
    const num = Number(r.shirt_number);
    const pos = str(r.position);
    const nationality = str(r.nationality);
    c.players.push({
      club,
      competition,
      player,
      ...(r.shirt_number != null && Number.isInteger(num) ? { number: num } : {}),
      ...(pos && POSITIONS.has(pos) ? { position: pos as OfbSquadRow["position"] } : {}),
      ...(nationality ? { nationality } : {}),
    });
  }
  const clubs = [...byKey.values()];
  for (const c of clubs)
    c.players.sort((a, b) => (a.number ?? 1000) - (b.number ?? 1000) || a.player.localeCompare(b.player));
  return clubs;
}

/** League code → French name (falls back to the English one). */
export function loadCompetitions(): Promise<Map<string, string>> {
  compsP ??= remember(
    loadManifest().then(async (m) => {
      const path = m.tables.competition?.path;
      const rows = path ? await readParquet(path, ["code", "name_fr", "name_en"]) : [];
      return new Map(rows.map((r) => [String(r.code), str(r.name_fr) ?? str(r.name_en) ?? String(r.code)]));
    }),
    () => (compsP = null),
  );
  return compsP;
}

export const fold = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/** Every word of the query must start a word of the text ("mbap" → "Kylian Mbappé"). */
export function matches(text: string, query: string): boolean {
  const words = fold(text).split(/[\s.'’-]+/);
  const terms = fold(query).split(/\s+/).filter(Boolean);
  return terms.length > 0 && terms.every((q) => words.some((w) => w.startsWith(q)));
}

// The data only gives the line; the central role of that line keeps the
// player in the right group of the roster (editable in the fiche).
const POSITION_OF: Record<NonNullable<OfbSquadRow["position"]>, PlayerPosition> = {
  GK: "G",
  DF: "DC",
  MF: "MC",
  FW: "BU",
};

// Lower-case particles kept with the surname ("de Lange", "van der Sar").
const PARTICLES = new Set([
  "de", "van", "der", "den", "la", "las", "los", "da", "das", "del", "della", "di",
  "do", "dos", "du", "des", "el", "le", "ter", "ten", "von", "y", "'t",
]);
const SUFFIX = /^(jr\.?|júnior|junior|neto|filho|sobrinho|ii|iii)$/i;

/** Surname as shown on a shirt: "Kylian Mbappé" → "Mbappé", "Frenkie de Jong" →
 *  "de Jong", "Gabriel Veron Jr." → "Veron Jr."; one-word names stay whole. */
export function shortName(full: string): string {
  const words = full.replace(/\s*\([^)]*\)/g, "").trim().split(/\s+/);
  let i = words.length - 1;
  if (i > 0 && SUFFIX.test(words[i])) i--;
  // never eat the first word: "Ben White" is White, not "Ben White"
  while (i > 1 && PARTICLES.has(words[i - 1].toLowerCase())) i--;
  return words.slice(Math.max(i, 0)).join(" ");
}

export function toImportedPlayer(r: OfbSquadRow, short = false): ImportedPlayer {
  return {
    name: short ? shortName(r.player) : r.player,
    ...(r.number != null ? { number: r.number } : {}),
    ...(r.position ? { position: POSITION_OF[r.position] } : {}),
    ...(r.nationality ? { attributes: { Nationalité: r.nationality } } : {}),
  };
}

export const rowKey = (r: OfbSquadRow) => `${r.club}\u0000${r.competition}\u0000${r.player}`;
