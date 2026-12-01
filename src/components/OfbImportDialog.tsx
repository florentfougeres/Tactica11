import { useEffect, useMemo, useState } from "react";
import type { ImportedPlayer } from "../csv";
import {
  OFB_SITE,
  fold,
  loadCompetitions,
  loadSeasons,
  loadSquads,
  matches,
  rowKey,
  shortName,
  toImportedPlayer,
  type OfbClub,
  type OfbSeason,
  type OfbSquadRow,
} from "../openFootballBase";
import FmSelect from "./FmSelect";
import Icon from "./Icon";

interface Props {
  existingNames: string[]; // players already in the roster, flagged in the lists
  onClose: () => void;
  onImport: (players: ImportedPlayer[]) => void;
}

type Mode = "club" | "player";

const LINE: Record<NonNullable<OfbSquadRow["position"]>, string> = {
  GK: "Gardien",
  DF: "Défenseur",
  MF: "Milieu",
  FW: "Attaquant",
};

const MAX_CLUBS = 40;
const MAX_PLAYERS = 60;

// Load a club's squad, or players searched by name, from OpenFootballBase
// (squads by season, read from Wikipedia) into the project's roster.
export default function OfbImportDialog({ existingNames, onClose, onImport }: Props) {
  const [seasons, setSeasons] = useState<OfbSeason[] | null>(null);
  const [season, setSeason] = useState("");
  const [clubs, setClubs] = useState<OfbClub[] | null>(null);
  const [comps, setComps] = useState<Map<string, string>>(new Map());
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const [mode, setMode] = useState<Mode>("club");
  const [query, setQuery] = useState("");
  const [club, setClub] = useState<OfbClub | null>(null);
  const [picked, setPicked] = useState<Map<string, OfbSquadRow>>(new Map());
  const [short, setShort] = useState(true); // "Mbappé" rather than "Kylian Mbappé"

  const existing = useMemo(() => new Set(existingNames.map(fold)), [existingNames]);
  const nameOf = (r: OfbSquadRow) => (short ? shortName(r.player) : r.player);
  const inRoster = (r: OfbSquadRow) => existing.has(fold(nameOf(r)));

  const fail = () =>
    setError("Impossible de charger les données OpenFootballBase. Vérifie ta connexion.");

  useEffect(() => {
    let live = true;
    loadSeasons()
      .then((s) => {
        if (!live) return;
        setSeasons(s);
        setSeason((cur) => cur || s[0]?.label || "");
      })
      .catch(() => live && fail());
    loadCompetitions()
      .then((c) => live && setComps(c))
      .catch(() => {}); // league names are a nicety: codes are shown instead
    return () => {
      live = false;
    };
  }, [retry]);

  useEffect(() => {
    const s = seasons?.find((x) => x.label === season);
    if (!s) return;
    let live = true;
    loadSquads(s)
      .then((c) => live && setClubs(c))
      .catch(() => live && fail());
    return () => {
      live = false;
    };
  }, [seasons, season, retry]);

  function reset() {
    setClub(null);
    setPicked(new Map());
  }

  const clubResults = useMemo(() => {
    if (!clubs || mode !== "club" || club) return [];
    return clubs
      .filter((c) => matches(c.club, query) || matches(comps.get(c.competition) ?? "", query))
      .sort((a, b) => b.players.length - a.players.length || a.club.localeCompare(b.club))
      .slice(0, MAX_CLUBS);
  }, [clubs, mode, club, query, comps]);

  const playerResults = useMemo(() => {
    if (!clubs || mode !== "player" || fold(query).length < 2) return [];
    const out: OfbSquadRow[] = [];
    for (const c of clubs) {
      for (const p of c.players) if (matches(p.player, query)) out.push(p);
    }
    return out.sort((a, b) => a.player.localeCompare(b.player)).slice(0, MAX_PLAYERS);
  }, [clubs, mode, query]);

  function openClub(c: OfbClub) {
    setClub(c);
    setPicked(new Map(c.players.filter((p) => !inRoster(p)).map((p) => [rowKey(p), p])));
  }

  function toggle(r: OfbSquadRow) {
    setPicked((m) => {
      const next = new Map(m);
      if (next.has(rowKey(r))) next.delete(rowKey(r));
      else next.set(rowKey(r), r);
      return next;
    });
  }

  function confirm() {
    if (picked.size === 0) return;
    onImport([...picked.values()].map((r) => toImportedPlayer(r, short)));
    onClose();
  }

  function retryLoad() {
    setError(null);
    setRetry((n) => n + 1);
  }

  const leagueName = (code: string) => comps.get(code) ?? code;
  const count = picked.size;
  const loading = !error && (!seasons || !clubs);

  const row = (r: OfbSquadRow, withClub: boolean) => (
    <li key={rowKey(r)}>
      <label className="modal__check ofb__player">
        <input type="checkbox" checked={picked.has(rowKey(r))} onChange={() => toggle(r)} />
        <span className="modal__num">{r.number ?? "–"}</span>
        <span className="ofb__name">
          {nameOf(r)}
          <small>
            {[
              nameOf(r) !== r.player ? r.player : null,
              withClub ? r.club : null,
              r.position ? LINE[r.position] : null,
              r.nationality,
            ]
              .filter(Boolean)
              .join(" · ")}
          </small>
        </span>
        {inRoster(r) && <span className="ofb__tag">Déjà dans l'effectif</span>}
      </label>
    </li>
  );

  return (
    <div className="modal-backdrop" onPointerDown={onClose}>
      <div
        className="modal modal--wide glass"
        role="dialog"
        aria-label="Importer depuis OpenFootballBase"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <header className="modal__header">
          <h2>Importer depuis OpenFootballBase</h2>
          <button className="modal__close" onClick={onClose} aria-label="Fermer">
            <Icon name="close" />
          </button>
        </header>

        <div className="modal__body">
          <div className="ofb__controls">
            <div className="seg" role="group" aria-label="Type d'import">
              {(["club", "player"] as Mode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  className={`seg__btn${mode === m ? " is-active" : ""}`}
                  aria-pressed={mode === m}
                  onClick={() => {
                    setMode(m);
                    setQuery("");
                    reset();
                  }}
                >
                  {m === "club" ? "Effectif d'un club" : "Chercher des joueurs"}
                </button>
              ))}
            </div>
            {seasons && seasons.length > 0 && (
              <FmSelect
                value={season}
                options={seasons.map((s) => ({ value: s.label, label: `Saison ${s.label}` }))}
                onChange={(v) => {
                  setSeason(v);
                  setClubs(null);
                  reset();
                }}
                ariaLabel="Saison"
                className="ofb__season"
              />
            )}
          </div>

          {error ? (
            <div className="ofb__state">
              <p className="modal__error">{error}</p>
              <button type="button" className="btn" onClick={retryLoad}>
                Réessayer
              </button>
            </div>
          ) : loading ? (
            <p className="modal__hint ofb__state">Chargement des effectifs…</p>
          ) : club ? (
            <div className="modal__preview">
              <div className="pimport__list-head">
                <button type="button" className="pimport__all" onClick={reset}>
                  ← Autres clubs
                </button>
                <button
                  type="button"
                  className="pimport__all"
                  onClick={() =>
                    setPicked(
                      count === club.players.length
                        ? new Map()
                        : new Map(club.players.map((p) => [rowKey(p), p])),
                    )
                  }
                >
                  {count === club.players.length ? "Tout décocher" : "Tout cocher"}
                </button>
              </div>
              <p className="ofb__club-title">
                {club.club}
                <small>
                  {leagueName(club.competition)} · {club.players.length} joueurs
                </small>
              </p>
              <ul className="ofb__list">{club.players.map((p) => row(p, false))}</ul>
            </div>
          ) : (
            <>
              <label className="roster-search ofb__search">
                <Icon name="search" size={14} />
                <input
                  type="search"
                  autoFocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={mode === "club" ? "Nom du club ou du championnat" : "Nom du joueur"}
                  aria-label={mode === "club" ? "Rechercher un club" : "Rechercher un joueur"}
                />
              </label>

              {mode === "club" ? (
                !fold(query) ? (
                  <p className="modal__hint">
                    {clubs!.length} clubs pour la saison {season}. Tape le nom d'un club (ex. « Marseille »)
                    ou d'un championnat (« Ligue 1 »).
                  </p>
                ) : clubResults.length === 0 ? (
                  <p className="modal__hint">Aucun club ne correspond.</p>
                ) : (
                  <ul className="ofb__list ofb__clubs">
                    {clubResults.map((c) => (
                      <li key={`${c.club}\u0000${c.competition}`}>
                        <button type="button" className="ofb__club" onClick={() => openClub(c)}>
                          <span className="ofb__name">
                            {c.club}
                            <small>{leagueName(c.competition)}</small>
                          </span>
                          <span className="ofb__count">{c.players.length} joueurs</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )
              ) : fold(query).length < 2 ? (
                <p className="modal__hint">
                  Tape au moins deux lettres du nom. Coche les joueurs voulus : la sélection est gardée d'une
                  recherche à l'autre.
                </p>
              ) : playerResults.length === 0 ? (
                <p className="modal__hint">Aucun joueur trouvé pour la saison {season}.</p>
              ) : (
                <ul className="ofb__list">{playerResults.map((p) => row(p, true))}</ul>
              )}
            </>
          )}

          <label className="modal__check">
            <input type="checkbox" checked={short} onChange={(e) => setShort(e.target.checked)} />
            Nom de famille uniquement (« Mbappé » plutôt que « Kylian Mbappé »)
          </label>

          <p className="modal__hint ofb__credit">
            Effectifs issus de Wikipedia via{" "}
            <a href={OFB_SITE} target="_blank" rel="noreferrer">
              OpenFootballBase
            </a>{" "}
            (CC BY-SA 4.0). Le poste importé est celui de la ligne (gardien, défenseur central, milieu
            central, avant-centre) : à affiner dans la fiche.
          </p>

          <div className="modal__actions">
            <button className="btn btn--ghost" onClick={onClose}>
              Annuler
            </button>
            <button className="btn btn--primary" disabled={count === 0} onClick={confirm}>
              Importer {count} joueur{count > 1 ? "s" : ""}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
