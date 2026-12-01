import {
  parsePosition,
  type AttrType,
  type Lineup,
  type Player,
  type PlayerPosition,
  type Project,
} from "../types";
import { uid } from "../storage";
import type { ImportedPlayer } from "../csv";

const POSITION_COLUMN = /^(poste|position|pos)$/i;

type ProjectUpdater = (fn: (p: Project) => Project) => void;
type LineupUpdater = (fn: (l: Lineup) => Lineup) => void;

interface PlayerRefs {
  // sub: who was on the bench of that slot (App promotes them when the
  // starter goes, so restoring must demote them back).
  slots: { slotId: string; field: "starterId" | "subId"; sub: string | null }[];
  tokens: { spId: string; token: Lineup["setPieces"][number]["tokens"][number]; index: number }[];
}

// Player roster + custom attribute columns, shared across every compo in the
// current project.
export function usePlayerRoster(
  updateProject: ProjectUpdater,
  setLineup: LineupUpdater,
) {
  // Returns the new player's id so the roster can open its fiche right away.
  const addPlayer = (name: string, number?: number): string => {
    const id = uid("p");
    updateProject((p) => ({
      ...p,
      players: [
        ...p.players,
        { id, name, ...(number != null ? { number } : {}) },
      ],
    }));
    return id;
  };

  // Patch a player's own fields (fiche joueur); an undefined value clears it.
  const updatePlayer = (id: string, patch: Partial<Omit<Player, "id">>) =>
    updateProject((p) => ({
      ...p,
      players: p.players.map((pl) => {
        if (pl.id !== id) return pl;
        const next: Player = { ...pl, ...patch };
        (Object.keys(patch) as (keyof typeof patch)[]).forEach((k) => {
          if (patch[k] === undefined) delete next[k];
        });
        return next;
      }),
    }));

  // Quick-create from an empty pitch slot (base mode): mint a player with a
  // name and/or shirt number and drop it straight into the slot as starter,
  // skipping the roster tab.
  const createPlayerInSlot = (slotId: string, name: string, number?: number) => {
    const id = uid("p");
    updateProject((p) => ({
      ...p,
      players: [
        ...p.players,
        { id, name, ...(number != null ? { number } : {}) },
      ],
    }));
    setLineup((l) => ({
      ...l,
      slots: l.slots.map((s) =>
        s.id === slotId ? { ...s, starterId: id } : s,
      ),
    }));
  };

  // Set or clear a player's (optional) shirt number. Pass null to remove it.
  const setPlayerNumber = (id: string, number: number | null) =>
    updateProject((p) => ({
      ...p,
      players: p.players.map((pl) => {
        if (pl.id !== id) return pl;
        if (number == null) {
          const { number: _omit, ...rest } = pl;
          return rest;
        }
        return { ...pl, number };
      }),
    }));

  // Extra CSV columns (beyond name/number) are matched to an existing
  // roster attribute column by name, or create a new one on the fly.
  const addPlayers = (players: ImportedPlayer[]) =>
    updateProject((p) => {
      const attributeDefs = [...p.attributeDefs];
      const attrIdForLabel = (label: string, type: AttrType): string => {
        const existing = attributeDefs.find(
          (d) => d.name.trim().toLowerCase() === label.trim().toLowerCase(),
        );
        if (existing) return existing.id;
        const def = { id: uid("attr"), name: label, type };
        attributeDefs.push(def);
        return def.id;
      };

      const newPlayers = players.map((pl): Player => {
        let attributes: Record<string, string | number> | undefined;
        let position: PlayerPosition | undefined = pl.position;
        if (pl.attributes) {
          attributes = {};
          for (const [label, value] of Object.entries(pl.attributes)) {
            // A recognisable "Poste" column fills the player's position.
            if (!position && POSITION_COLUMN.test(label.trim())) {
              position = parsePosition(String(value));
              if (position) continue;
            }
            const type: AttrType = typeof value === "number" ? "number" : "text";
            attributes[attrIdForLabel(label, type)] = value;
          }
          if (!Object.keys(attributes).length) attributes = undefined;
        }
        return {
          id: uid("p"),
          name: pl.name,
          ...(pl.number != null ? { number: pl.number } : {}),
          ...(position ? { position } : {}),
          ...(attributes ? { attributes } : {}),
        };
      });

      return { ...p, attributeDefs, players: [...p.players, ...newPlayers] };
    });

  const renamePlayer = (id: string, name: string) =>
    updateProject((p) => ({
      ...p,
      players: p.players.map((pl) => (pl.id === id ? { ...pl, name } : pl)),
    }));

  // Removing a player clears its reference from every slot of every compo in
  // the project (the roster is shared), not just the one currently open. The
  // currently-open compo also needs a direct write, since it only lives in
  // `project.lineups` once the debounced sync effect folds it back in. Set
  // pieces hold a bare `playerId` on their tokens (no "empty" state to fall
  // back to like a slot), so a removed player's tokens are dropped outright.
  // Returns a restore function (the "Annuler" of the deletion toast): it puts
  // back the player and only the references that are still free, so edits
  // made in between are kept.
  const removePlayer = (id: string): (() => void) => {
    let removed: { player: Player; index: number } | null = null;
    // lineup id → slot fields and set-piece tokens that pointed at the player
    const refs = new Map<string, PlayerRefs>();
    const collect = (l: Lineup) => {
      refs.set(l.id, {
        slots: l.slots.flatMap((s) => [
          ...(s.starterId === id ? [{ slotId: s.id, field: "starterId" as const, sub: s.subId }] : []),
          ...(s.subId === id ? [{ slotId: s.id, field: "subId" as const, sub: null }] : []),
        ]),
        tokens: l.setPieces.flatMap((sp) =>
          sp.tokens.flatMap((token, index) => (token.playerId === id ? [{ spId: sp.id, token, index }] : [])),
        ),
      });
    };
    const clearSlots = (slots: Lineup["slots"]) =>
      slots.map((s) => ({
        ...s,
        starterId: s.starterId === id ? null : s.starterId,
        subId: s.subId === id ? null : s.subId,
      }));
    const clearSetPieces = (setPieces: Lineup["setPieces"]) =>
      setPieces.map((sp) => ({
        ...sp,
        tokens: sp.tokens.filter((t) => t.playerId !== id),
      }));
    const clear = (l: Lineup) => ({ ...l, slots: clearSlots(l.slots), setPieces: clearSetPieces(l.setPieces) });
    updateProject((p) => {
      const index = p.players.findIndex((pl) => pl.id === id);
      if (index >= 0) removed = { player: p.players[index], index };
      p.lineups.forEach(collect);
      return { ...p, players: p.players.filter((pl) => pl.id !== id), lineups: p.lineups.map(clear) };
    });
    // The open compo is the freshest copy of its own references.
    setLineup((l) => {
      collect(l);
      return clear(l);
    });

    const restoreLineup = (l: Lineup): Lineup => {
      const r = refs.get(l.id);
      if (!r) return l;
      return {
        ...l,
        slots: l.slots.map((s) => {
          let next = s;
          for (const ref of r.slots) {
            if (ref.slotId !== s.id) continue;
            if (!next[ref.field]) next = { ...next, [ref.field]: id };
            // the former sub was auto-promoted and nothing else changed: swap back
            else if (ref.field === "starterId" && ref.sub && next.starterId === ref.sub && !next.subId)
              next = { ...next, starterId: id, subId: ref.sub };
          }
          return next;
        }),
        setPieces: l.setPieces.map((sp) => {
          const mine = r.tokens.filter((t) => t.spId === sp.id && !sp.tokens.some((x) => x.id === t.token.id));
          if (!mine.length) return sp;
          const tokens = [...sp.tokens];
          for (const t of mine) tokens.splice(Math.min(t.index, tokens.length), 0, t.token);
          return { ...sp, tokens };
        }),
      };
    };
    return () => {
      const back = removed;
      if (!back) return;
      updateProject((p) => {
        if (p.players.some((pl) => pl.id === id)) return p;
        const players = [...p.players];
        players.splice(Math.min(back.index, players.length), 0, back.player);
        return { ...p, players, lineups: p.lineups.map(restoreLineup) };
      });
      setLineup(restoreLineup);
    };
  };

  // Set/clear a custom attribute value for a player. Pass null to remove it.
  const setAttribute = (
    id: string,
    attrId: string,
    value: string | number | null,
  ) =>
    updateProject((p) => ({
      ...p,
      players: p.players.map((pl) => {
        if (pl.id !== id) return pl;
        const attributes = { ...pl.attributes };
        if (value == null) delete attributes[attrId];
        else attributes[attrId] = value;
        return { ...pl, attributes };
      }),
    }));

  const addColumn = (name: string, type: AttrType) =>
    updateProject((p) => ({
      ...p,
      attributeDefs: [...p.attributeDefs, { id: uid("attr"), name, type }],
    }));

  const renameColumn = (attrId: string, name: string) =>
    updateProject((p) => ({
      ...p,
      attributeDefs: p.attributeDefs.map((d) =>
        d.id === attrId ? { ...d, name } : d,
      ),
    }));

  // Returns a restore function: the column back in place, with the values
  // of players who haven't got a new one since.
  const removeColumn = (attrId: string): (() => void) => {
    let removed: { def: Project["attributeDefs"][number]; index: number; values: Map<string, string | number> } | null = null;
    updateProject((p) => {
      const index = p.attributeDefs.findIndex((d) => d.id === attrId);
      if (index < 0) return p;
      const values = new Map<string, string | number>();
      for (const pl of p.players) if (pl.attributes && attrId in pl.attributes) values.set(pl.id, pl.attributes[attrId]);
      removed = { def: p.attributeDefs[index], index, values };
      return {
        ...p,
        attributeDefs: p.attributeDefs.filter((d) => d.id !== attrId),
        players: p.players.map((pl) => {
          if (!pl.attributes || !(attrId in pl.attributes)) return pl;
          const attributes = { ...pl.attributes };
          delete attributes[attrId];
          return { ...pl, attributes };
        }),
      };
    });
    return () => {
      const back = removed;
      if (!back) return;
      updateProject((p) => {
        if (p.attributeDefs.some((d) => d.id === attrId)) return p;
        const attributeDefs = [...p.attributeDefs];
        attributeDefs.splice(Math.min(back.index, attributeDefs.length), 0, back.def);
        return {
          ...p,
          attributeDefs,
          players: p.players.map((pl) =>
            back.values.has(pl.id) && pl.attributes?.[attrId] == null
              ? { ...pl, attributes: { ...pl.attributes, [attrId]: back.values.get(pl.id)! } }
              : pl,
          ),
        };
      });
    };
  };

  return {
    addPlayer,
    updatePlayer,
    createPlayerInSlot,
    setPlayerNumber,
    addPlayers,
    renamePlayer,
    removePlayer,
    setAttribute,
    addColumn,
    renameColumn,
    removeColumn,
  };
}
