import { forwardRef, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type {
  InfluenceMode,
  Opponent,
  Orient,
  Phase,
  Player,
  Pos,
  Slot,
  ZoneRadii,
} from "../types";
import { DEFAULT_ZONE, posToPx } from "../types";
import RotatePitchButton from "./RotatePitchButton";
import PitchTurfLayer, { type TurfLook } from "./PitchTurf";
import PositionalGrid from "./PositionalGrid";
import PhaseToggle from "./PhaseToggle";
import PitchToken, { TOKEN_SIZE } from "./PitchToken";
import OpponentToken from "./OpponentToken";
import HeatmapOverlay from "./HeatmapOverlay";
import InfluenceHandles from "./InfluenceHandles";
import Icon from "./Icon";
import FmSelect from "./FmSelect";
interface Props {
  slots: Slot[];
  phase: Phase;
  // Whether to render the Base/Attaque/Défense toggle inline above the pitch.
  // Normally it lives in the top view-row next to Compo/Effectif; in
  // presentation mode that row is hidden, so the pitch renders it itself.
  showPhaseToggle?: boolean;
  playerById: (id: string | null) => Player | null;
  selectedSlot: string | null;
  dropActive?: boolean;
  influenceMode: InfluenceMode;
  orient: Orient;
  look: TurfLook; // follows the app theme
  onToggleOrient: () => void;
  onPhase: (phase: Phase) => void;
  onSelect: (slotId: string | null) => void;
  onMove: (slotId: string, pos: { x: number; y: number }) => void;
  onSetRoleLabel: (slotId: string, text: string) => void;
  onPlayerDrop: (slotId: string, point: { x: number; y: number }) => void;
  onRemoveStarter: (slotId: string) => void;
  onRemoveSub: (slotId: string) => void;
  onSwap: (slotId: string) => void;
  onSetNumber: (playerId: string, number: number | null) => void;
  onRenamePlayer: (playerId: string, name: string) => void;
  onCreatePlayer: (slotId: string, name: string, number?: number) => void;
  benchPlayers: Player[]; // available players, offered in the slot popovers
  onPlacePlayer: (slotId: string, playerId: string) => void;
  onInfluence: (slotId: string, radii: ZoneRadii) => void;
  blend: number; // Défense(0) ↔ Attaque(1) scrub, owned by App
  scrubbing: boolean; // user is dragging the scrub → follow it 1:1
  showGrid: boolean; // positional-grid overlay
  showNumbers: boolean; // base-only: swap the disc's role/number labels
  opponents: Opponent[];
  opponentMode: boolean;
  opponentColor: string;
  opponentColor2?: string;
  onMoveOpponent: (id: string, pos: { x: number; y: number }) => void;
  onLabelOpponent: (id: string, label: string) => void;
}

const Pitch = forwardRef<HTMLDivElement, Props>(function Pitch(
  {
    slots,
    phase,
    showPhaseToggle = false,
    playerById,
    selectedSlot,
    dropActive,
    influenceMode,
    orient,
    look,
    onToggleOrient,
    onPhase,
    onSelect,
    onMove,
    onSetRoleLabel,
    onPlayerDrop,
    onRemoveStarter,
    onRemoveSub,
    onSwap,
    onSetNumber,
    onRenamePlayer,
    onCreatePlayer,
    benchPlayers,
    onPlacePlayer,
    onInfluence,
    blend,
    scrubbing,
    showGrid,
    showNumbers,
    opponents,
    opponentMode,
    opponentColor,
    opponentColor2,
    onMoveOpponent,
    onLabelOpponent,
  },
  ref,
) {
  const innerRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  // True while a token is being dragged — lets the token escape the pitch's
  // overflow:hidden (e.g. when dragging onto the bench) and float above it.
  const [tokenDragging, setTokenDragging] = useState(false);
  // Live centre while dragging a token (so the heatmap follows it).
  const [liveCenter, setLiveCenter] = useState<{ x: number; y: number } | null>(
    null,
  );
  // blend / scrubbing / showGrid are owned by App (the controls live in the
  // Effectif panel) and arrive as props.
  const atEndpoint = blend === 0 || blend === 1;
  const frozen = phase !== "base" && !atEndpoint;

  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const displayPos = (slot: Slot) =>
    phase === "base"
      ? slot.positions.base
      : {
          x: lerp(slot.positions.defense.x, slot.positions.attack.x, blend),
          y: lerp(slot.positions.defense.y, slot.positions.attack.y, blend),
        };

  // Opponents have no base disposition; lerp between defense (0) and attack (1)
  // so they scrub along with our tokens.
  const displayOppPos = (o: Opponent) => ({
    x: lerp(o.positions.defense.x, o.positions.attack.x, blend),
    y: lerp(o.positions.defense.y, o.positions.attack.y, blend),
  });

  const onPitch = phase !== "base";
  const showPlayer = onPitch && !frozen && influenceMode === "player";
  const showTeam = onPitch && !frozen && influenceMode === "team";

  const handleDragActive = (active: boolean) => {
    setTokenDragging(active);
    if (!active) setLiveCenter(null);
  };
  const handleDragMove = (slotId: string, center: { x: number; y: number }) => {
    if (slotId === selectedSlot) setLiveCenter(center);
  };

  useEffect(() => {
    const el = innerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      setSize({ w: el.clientWidth, h: el.clientHeight });
    });
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  const selected = slots.find((s) => s.id === selectedSlot) ?? null;
  const selectedStarter = selected ? playerById(selected.starterId) : null;
  const radii = selected?.influence?.[phase] ?? DEFAULT_ZONE;
  const staticCenter = selected
    ? posToPx(selected.positions[phase], size, orient)
    : { x: 0, y: 0 };
  const staticCx = staticCenter.x;
  const staticCy = staticCenter.y;

  // Close the popover on any click outside it (and outside the filled tokens,
  // so tapping another token re-selects instead of just closing), or Escape.
  useEffect(() => {
    if (!selectedSlot) return;
    function onDown(e: PointerEvent) {
      const t = e.target as HTMLElement | null;
      if (
        t?.closest(".slot-pop") ||
        t?.closest(".fmselect__menu") ||
        t?.closest(".token--filled") ||
        t?.closest(".bench__footer") ||
        t?.closest(".zone-handles")
      )
        return;
      onSelect(null);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape" && !e.defaultPrevented) onSelect(null);
    }
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [selectedSlot, onSelect]);

  return (
    <div className={`pitch-col pitch-col--${orient}`}>
      {showPhaseToggle && (
        <div className="pitch-bar">
          <PhaseToggle phase={phase} onPhase={onPhase} />
        </div>
      )}
      <RotatePitchButton orient={orient} onToggle={onToggleOrient} />

      <div
        className={`pitch-wrap ${
          tokenDragging && phase === "base" ? "pitch-wrap--dragging" : ""
        }`}
        ref={ref}
      >
        <div
          className={`pitch ${dropActive ? "pitch--drop" : ""} ${
            tokenDragging && phase === "base" ? "pitch--dragging" : ""
          } ${orient === "landscape" ? "pitch--landscape" : ""}`}
        >
          <div className="pitch__field" ref={innerRef}>
          <PitchTurfLayer orient={orient} look={look} />
          {showGrid && <PositionalGrid orient={orient} />}

          {showTeam &&
            size.w > 0 &&
            slots
              .filter((s) => s.starterId)
              .map((s) => {
                const c = posToPx(s.positions[phase], size, orient);
                return (
                  <HeatmapOverlay
                    key={s.id}
                    cx={c.x}
                    cy={c.y}
                    size={size}
                    radii={s.influence?.[phase] ?? DEFAULT_ZONE}
                    orient={orient}
                    intensity={0.42}
                    animated={false}
                  />
                );
              })}

          {showPlayer && selected && selectedStarter && size.w > 0 && (
            <HeatmapOverlay
              cx={liveCenter ? liveCenter.x : staticCx}
              cy={liveCenter ? liveCenter.y : staticCy}
              size={size}
              radii={radii}
              orient={orient}
            />
          )}

          {showPlayer &&
            selected &&
            selectedStarter &&
            size.w > 0 &&
            !tokenDragging && (
              <InfluenceHandles
                cx={staticCx}
                cy={staticCy}
                size={size}
                radii={radii}
                orient={orient}
                pitchRef={innerRef}
                onChange={(next) => onInfluence(selected.id, next)}
              />
            )}

        {dropActive && (
          <div className="pitch__drop-hint">Dépose le joueur sur un poste</div>
        )}

        {opponentMode &&
          phase !== "base" &&
          size.w > 0 &&
          opponents.map((o) => (
            <OpponentToken
              key={o.id}
              opponent={o}
              pos={displayOppPos(o)}
              size={size}
              orient={orient}
              color={opponentColor}
              color2={opponentColor2}
              editable={!frozen}
              instant={scrubbing}
              onMove={onMoveOpponent}
              onLabel={onLabelOpponent}
            />
          ))}

        {size.w > 0 &&
          slots.map((slot) => (
            <PitchToken
              key={slot.id}
              slot={slot}
              starter={playerById(slot.starterId)}
              sub={playerById(slot.subId)}
              phase={phase}
              pos={displayPos(slot)}
              frozen={frozen}
              showNumbers={showNumbers}
              instant={scrubbing}
              size={size}
              orient={orient}
              selected={selectedSlot === slot.id}
              onSelect={onSelect}
              onMove={onMove}
              onRemove={onRemoveStarter}
              onPlayerDrop={onPlayerDrop}
              onDragActiveChange={handleDragActive}
              onDragMove={handleDragMove}
            />
          ))}

        {selected && selectedStarter && size.w > 0 && phase === "base" && (
          <SlotPopover
            key={selected.id}
            slot={selected}
            starter={selectedStarter}
            sub={playerById(selected.subId)}
            size={size}
            phase={phase}
            orient={orient}
            fieldRef={innerRef}
            onRemoveStarter={onRemoveStarter}
            onRemoveSub={onRemoveSub}
            onSwap={onSwap}
            onSetNumber={onSetNumber}
            onRename={onRenamePlayer}
            bench={<BenchPicker players={benchPlayers} onPick={(id) => onPlacePlayer(selected.id, id)} />}
          />
        )}

        {selected && !selectedStarter && size.w > 0 && phase === "base" && (
          <EmptySlotPopover
            key={selected.id}
            slot={selected}
            size={size}
            phase={phase}
            orient={orient}
            fieldRef={innerRef}
            onCreate={(name, number) => onCreatePlayer(selected.id, name, number)}
            bench={<BenchPicker players={benchPlayers} onPick={(id) => onPlacePlayer(selected.id, id)} />}
          />
        )}

        {selected && size.w > 0 && phase !== "base" && !frozen && (
          <RoleLabelPopover
            key={`${selected.id}-role`}
            slot={selected}
            phase={phase}
            pos={displayPos(selected)}
            size={size}
            orient={orient}
            fieldRef={innerRef}
            onChange={(text) => onSetRoleLabel(selected.id, text)}
          />
        )}
          </div>
        </div>

      </div>

    </div>
  );
});

export default Pitch;

function SlotPopover({
  slot,
  starter,
  sub,
  size,
  phase,
  orient,
  fieldRef,
  onRemoveStarter,
  onRemoveSub,
  onSwap,
  onSetNumber,
  onRename,
  bench,
}: {
  slot: Slot;
  starter: Player;
  sub: Player | null;
  size: { w: number; h: number };
  phase: Phase;
  orient: Orient;
  fieldRef: React.RefObject<HTMLDivElement | null>;
  onRemoveStarter: (slotId: string) => void;
  onRemoveSub: (slotId: string) => void;
  onSwap: (slotId: string) => void;
  onSetNumber: (playerId: string, number: number | null) => void;
  onRename: (playerId: string, name: string) => void;
  bench: ReactNode;
}) {
  const [numVal, setNumVal] = useState(
    starter.number != null ? String(starter.number) : "",
  );
  const [nameVal, setNameVal] = useState(starter.name);

  const popRef = useRef<HTMLDivElement>(null);
  usePopoverFocus(popRef, slot.id, true);

  function commitNum() {
    const n = parseInt(numVal.trim(), 10);
    onSetNumber(starter.id, Number.isNaN(n) ? null : n);
  }

  function commitName() {
    onRename(starter.id, nameVal.trim());
  }

  const c = posToPx(slot.positions[phase], size, orient);
  // Anchor against the field's on-screen rect so the popover can live in a body
  // portal — escaping the pitch's overflow:hidden (which used to clip it).
  const rect = fieldRef.current?.getBoundingClientRect();
  if (!rect) return null;
  const cx = rect.left + c.x;
  const cyTop = rect.top + c.y;
  // Place the popover below the token, flipping above near the bottom edge.
  const below = c.y < size.h - 150;
  const top = below
    ? cyTop + TOKEN_SIZE / 2 + 18
    : cyTop - TOKEN_SIZE / 2 - 18;
  // Keep it on screen horizontally (half its max width = 115px).
  const left = Math.min(Math.max(cx, 123), window.innerWidth - 123);

  return createPortal(
    <div
      className="slot-pop-anchor"
      style={{
        position: "fixed",
        left,
        top,
        transform: `translate(-50%, ${below ? "0" : "-100%"})`,
      }}
    >
      <div ref={popRef} className="slot-pop glass" onPointerDown={(e) => e.stopPropagation()}>
        <div className="slot-pop__row">
          <span className="slot-pop__tag slot-pop__tag--starter">
            Titulaire
          </span>
          <input
            className="slot-pop__name-input"
            value={nameVal}
            onChange={(e) => setNameVal(e.target.value)}
            onBlur={commitName}
            onKeyDown={(e) => {
              if (e.key === "Enter") commitName();
            }}
            placeholder="Nom"
            title="Nom du titulaire"
            aria-label="Nom du titulaire"
          />
          <input
            className="slot-pop__num"
            value={numVal}
            onChange={(e) =>
              setNumVal(e.target.value.replace(/\D/g, "").slice(0, 2))
            }
            onBlur={commitNum}
            onKeyDown={(e) => {
              if (e.key === "Enter") commitNum();
            }}
            inputMode="numeric"
            placeholder="N°"
            title="Numéro (optionnel)"
            aria-label="Numéro du titulaire"
          />
          <button
            className="slot-pop__btn"
            onClick={() => onRemoveStarter(slot.id)}
            title="Renvoyer au vivier"
            aria-label="Renvoyer le titulaire au vivier"
          >
            <Icon name="return" size={14} />
          </button>
        </div>

        {sub && (
          <div className="slot-pop__row">
            <span className="slot-pop__tag">Remplaçant</span>
            <span className="slot-pop__name">{sub.name}</span>
            <button
              className="slot-pop__btn"
              onClick={() => onSwap(slot.id)}
              title="Promouvoir titulaire"
              aria-label="Promouvoir le remplaçant titulaire"
            >
              <Icon name="swap" size={14} />
            </button>
            <button
              className="slot-pop__btn"
              onClick={() => onRemoveSub(slot.id)}
              title="Renvoyer au vivier"
              aria-label="Renvoyer le remplaçant au vivier"
            >
              <Icon name="return" size={14} />
            </button>
          </div>
        )}
        {bench}
      </div>
    </div>,
    document.body,
  );
}

// Base-only: clicking an empty slot opens this instead of SlotPopover — lets
// you spin up a new player (name and/or shirt number) without leaving the
// pitch for the roster tab.
function EmptySlotPopover({
  slot,
  size,
  phase,
  orient,
  fieldRef,
  onCreate,
  bench,
}: {
  slot: Slot;
  size: { w: number; h: number };
  phase: Phase;
  orient: Orient;
  fieldRef: React.RefObject<HTMLDivElement | null>;
  onCreate: (name: string, number?: number) => void;
  bench: ReactNode;
}) {
  const [nameVal, setNameVal] = useState("");
  const [numVal, setNumVal] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const popRef = useRef<HTMLDivElement>(null);
  usePopoverFocus(popRef, slot.id, false);
  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  function commit() {
    const n = parseInt(numVal.trim(), 10);
    onCreate(nameVal.trim(), Number.isNaN(n) ? undefined : n);
  }

  const c = posToPx(slot.positions[phase], size, orient);
  const rect = fieldRef.current?.getBoundingClientRect();
  if (!rect) return null;
  const cx = rect.left + c.x;
  const cyTop = rect.top + c.y;
  const below = c.y < size.h - 150;
  const top = below
    ? cyTop + TOKEN_SIZE / 2 + 18
    : cyTop - TOKEN_SIZE / 2 - 18;
  const left = Math.min(Math.max(cx, 105), window.innerWidth - 105);

  return createPortal(
    <div
      className="slot-pop-anchor"
      style={{
        position: "fixed",
        left,
        top,
        transform: `translate(-50%, ${below ? "0" : "-100%"})`,
      }}
    >
      <div ref={popRef} className="slot-pop glass" onPointerDown={(e) => e.stopPropagation()}>
        <div className="slot-pop__row">
          <input
            ref={inputRef}
            className="slot-pop__name-input"
            value={nameVal}
            onChange={(e) => setNameVal(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") commit();
            }}
            placeholder="Nom"
            title="Nom du joueur (optionnel)"
            aria-label="Nom du nouveau joueur"
          />
          <input
            className="slot-pop__num"
            value={numVal}
            onChange={(e) =>
              setNumVal(e.target.value.replace(/\D/g, "").slice(0, 2))
            }
            onKeyDown={(e) => {
              if (e.key === "Enter") commit();
            }}
            inputMode="numeric"
            placeholder="N°"
            title="Numéro du joueur (optionnel)"
            aria-label="Numéro du nouveau joueur"
          />
          <button
            className="slot-pop__btn"
            onClick={commit}
            title="Créer le joueur"
            aria-label="Créer le joueur"
          >
            <Icon name="check" />
          </button>
        </div>
        {bench}
      </div>
    </div>,
    document.body,
  );
}

// Attack/defense only: lets you freely relabel a slot's role badge (e.g.
// "MOC" → "ZZ"). Clearing the field reverts to the formation's role.
function RoleLabelPopover({
  slot,
  phase,
  pos,
  size,
  orient,
  fieldRef,
  onChange,
}: {
  slot: Slot;
  phase: Phase;
  pos: Pos;
  size: { w: number; h: number };
  orient: Orient;
  fieldRef: React.RefObject<HTMLDivElement | null>;
  onChange: (text: string) => void;
}) {
  const current = slot.roleLabels?.[phase] ?? slot.role;
  const [val, setVal] = useState(current);

  useEffect(() => {
    setVal(current);
  }, [current]);

  const c = posToPx(pos, size, orient);
  const rect = fieldRef.current?.getBoundingClientRect();
  if (!rect) return null;
  const cx = rect.left + c.x;
  const cyTop = rect.top + c.y;
  const below = c.y < size.h - 90;
  const top = below ? cyTop + TOKEN_SIZE / 2 + 10 : cyTop - TOKEN_SIZE / 2 - 10;
  const left = Math.min(Math.max(cx, 70), window.innerWidth - 70);

  return createPortal(
    <div
      className="role-pop-anchor"
      style={{
        position: "fixed",
        left,
        top,
        transform: `translate(-50%, ${below ? "0" : "-100%"})`,
      }}
    >
      <div className="slot-pop glass" onPointerDown={(e) => e.stopPropagation()}>
        <input
          className="slot-pop__num role-pop__input"
          value={val}
          onChange={(e) => setVal(e.target.value.toUpperCase().slice(0, 5))}
          onBlur={() => onChange(val)}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
          }}
          placeholder={slot.role}
          title="Étiquette du poste pour cette phase (vide = revient au poste système)"
          aria-label="Étiquette du poste"
        />
      </div>
    </div>,
    document.body,
  );
}

// Slot popover row: put an available player in this slot without dragging
// (keyboard path; same cascade as a drop from the bench).
function BenchPicker({ players, onPick }: { players: Player[]; onPick: (playerId: string) => void }) {
  if (players.length === 0) return null;
  return (
    <div className="slot-pop__row">
      <FmSelect
        className="slot-pop__bench"
        ariaLabel="Placer un joueur du vivier"
        value=""
        options={[
          { value: "", label: "Placer un joueur du vivier…" },
          ...players.map((p) => ({
            value: p.id,
            label: `${p.number != null ? `${p.number} · ` : ""}${p.name}${p.position ? ` (${p.position})` : ""}`,
          })),
        ]}
        onChange={(id) => id && onPick(id)}
      />
    </div>
  );
}

// Slot popovers live in a <body> portal, out of the tab order after their
// token. When the token was opened from the keyboard (`grab`), move focus into
// the popover; when it closes with focus inside, hand focus back to the token.
function usePopoverFocus(ref: React.RefObject<HTMLDivElement | null>, slotId: string, grab: boolean) {
  useEffect(() => {
    const token = document.querySelector<HTMLElement>(`.token[data-slot="${slotId}"]`);
    const el = ref.current;
    if (grab && token?.matches(":focus-visible")) el?.querySelector<HTMLElement>("input, button")?.focus();
    let inside = el?.contains(document.activeElement) ?? false;
    const onIn = () => (inside = true);
    // relatedTarget null = focus went nowhere, which is also what Chrome
    // reports when the popover is removed with focus inside: keep the flag.
    const onOut = (e: FocusEvent) => {
      if (e.relatedTarget) inside = el?.contains(e.relatedTarget as Node) ?? false;
    };
    el?.addEventListener("focusin", onIn);
    el?.addEventListener("focusout", onOut);
    return () => {
      el?.removeEventListener("focusin", onIn);
      el?.removeEventListener("focusout", onOut);
      if (inside && token?.isConnected) token.focus();
    };
  }, [ref, slotId, grab]);
}
