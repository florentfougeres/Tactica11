import { describe, expect, it } from "vitest";
import { createDefaultProject, createSetPiece } from "../storage";
import type { Lineup, Project } from "../types";
// Not a real hook (no React state inside), so it is called outside a component.
import { usePlayerRoster as createRoster } from "./usePlayerRoster";

// The roster "hook" holds no React state: drive it with plain updaters over a
// project and the open compo (a copy of lineups[0], as in the app).
function setup() {
  const project: Project = createDefaultProject();
  project.players = [
    { id: "zz", name: "Zidane", number: 10, attributes: { a1: 90 } },
    { id: "th", name: "Henry", attributes: { a1: 95 } },
  ];
  project.attributeDefs = [{ id: "a1", name: "Vitesse", type: "number" }];
  const l = project.lineups[0];
  l.slots[0].starterId = "zz";
  l.slots[0].subId = "th";
  const corner = createSetPiece("corner", 0);
  corner.tokens = [
    { id: "t1", playerId: "zz", positions: { start: { x: 0, y: 0 }, mid: { x: 0, y: 0 }, end: { x: 0, y: 0 } } },
  ];
  l.setPieces = [corner];
  const state = { project, lineup: structuredClone(l) as Lineup };
  const roster = createRoster(
    (fn) => (state.project = fn(state.project)),
    (fn) => (state.lineup = fn(state.lineup)),
  );
  return { state, roster };
}

describe("removePlayer restore", () => {
  it("brings back the player, their slot and set-piece token", () => {
    const { state, roster } = setup();
    const restore = roster.removePlayer("zz");
    expect(state.project.players.map((p) => p.id)).toEqual(["th"]);
    expect(state.lineup.slots[0].starterId).toBeNull();
    expect(state.lineup.setPieces[0].tokens).toHaveLength(0);

    restore();
    expect(state.project.players.map((p) => p.id)).toEqual(["zz", "th"]);
    expect(state.lineup.slots[0]).toMatchObject({ starterId: "zz", subId: "th" });
    expect(state.lineup.setPieces[0].tokens.map((t) => t.id)).toEqual(["t1"]);
  });

  it("demotes the sub the app auto-promoted meanwhile", () => {
    const { state, roster } = setup();
    const restore = roster.removePlayer("zz");
    // App's effect: empty starter + sub → the sub steps up.
    state.lineup.slots[0] = { ...state.lineup.slots[0], starterId: "th", subId: null };
    restore();
    expect(state.lineup.slots[0]).toMatchObject({ starterId: "zz", subId: "th" });
  });

  it("leaves a slot alone when someone else took it", () => {
    const { state, roster } = setup();
    state.project.players.push({ id: "pp", name: "Pires" });
    const restore = roster.removePlayer("zz");
    state.lineup.slots[0] = { ...state.lineup.slots[0], starterId: "pp", subId: "th" };
    restore();
    expect(state.lineup.slots[0]).toMatchObject({ starterId: "pp", subId: "th" });
    expect(state.project.players.some((p) => p.id === "zz")).toBe(true);
  });
});

describe("removeColumn restore", () => {
  it("puts the column back with values not overwritten since", () => {
    const { state, roster } = setup();
    const restore = roster.removeColumn("a1");
    expect(state.project.attributeDefs).toHaveLength(0);
    expect(state.project.players[0].attributes).toEqual({});
    restore();
    expect(state.project.attributeDefs.map((d) => d.id)).toEqual(["a1"]);
    expect(state.project.players.map((p) => p.attributes?.a1)).toEqual([90, 95]);
  });
});
