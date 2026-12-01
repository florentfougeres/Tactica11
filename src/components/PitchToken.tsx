import { motion, type PanInfo } from "framer-motion";
import type { Orient, Phase, Player, Pos, Slot } from "../types";
import { useTokenMotion } from "../hooks/useTokenMotion";

export const TOKEN_SIZE = 54;

interface Props {
  slot: Slot;
  starter: Player | null;
  sub: Player | null;
  phase: Phase;
  pos: Pos; // display position in % (interpolated while scrubbing the slider)
  frozen: boolean; // mid-transition preview → no drag / select
  showNumbers: boolean; // base-only: shirt number becomes the main disc label
  instant: boolean; // follow the slider 1:1 instead of springing
  size: { w: number; h: number };
  orient: Orient;
  selected: boolean;
  onSelect: (slotId: string | null) => void;
  onMove: (slotId: string, pos: { x: number; y: number }) => void;
  onRemove: (slotId: string) => void; // base: send the starter back to the bench
  onPlayerDrop: (slotId: string, point: { x: number; y: number }) => void;
  onDragActiveChange: (active: boolean) => void;
  onDragMove: (slotId: string, center: { x: number; y: number }) => void;
}

const clampPct = (v: number) => Math.max(4, Math.min(96, v));

const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

export default function PitchToken({
  slot,
  starter,
  sub,
  phase,
  pos,
  frozen,
  showNumbers,
  instant,
  size,
  orient,
  selected,
  onSelect,
  onMove,
  onRemove,
  onPlayerDrop,
  onDragActiveChange,
  onDragMove,
}: Props) {
  const isBase = phase === "base";
  // Follows the phase / formation / stored position with a spring, except
  // while dragged; `moved` swallows the click a drag emits on release
  // (otherwise it would toggle the selection off right after dropping).
  const { x, y, moved, center, endDrag, snapBack, dropPos, dragHandlers } = useTokenMotion({
    pos,
    size,
    orient,
    tokenSize: TOKEN_SIZE,
    instant,
  });

  const empty = !starter;
  // Base phase: drag = move the player to another slot / bench (shape is locked,
  // so the token snaps back). Attack/defense: drag = reposition this token.
  // Mid-transition (frozen) the tokens are a read-only preview.
  const canDrag = !empty && !frozen;

  // Attack/defense: the role badge can be freely relabelled (e.g. "MOC" → "ZZ");
  // base always shows the system role.
  const effectiveRole =
    (!isBase && slot.roleLabels?.[phase]?.trim()) || slot.role;

  const label = starter ? starter.name || "Joueur" : effectiveRole;
  // Main disc is normally the position (role); the shirt number, when set,
  // rides as a small secondary disc — and only for the starter (titulaire).
  // Base-only toggle: swap the two — if there's no number, the main disc is
  // simply left blank rather than falling back to the role.
  const number = starter?.number;
  const swapLabels = isBase && showNumbers;
  const discPrimary = swapLabels ? (number ?? "") : effectiveRole;
  const discSecondary = swapLabels ? effectiveRole : (number ?? null);

  const toggleSelect = () => {
    // Empty slots are only selectable in base, where they open the quick
    // "create a player" popover.
    if (!empty || isBase) onSelect(selected ? null : slot.id);
  };

  // Keyboard path for every drag: Enter/Space selects (base: opens the slot
  // popover — swap, bench picker…), arrows nudge the token outside base
  // (Shift = bigger step), Delete sends the starter back to the bench.
  function handleKeyDown(e: React.KeyboardEvent) {
    if (frozen) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      toggleSelect();
      return;
    }
    if ((e.key === "Delete" || e.key === "Backspace") && isBase && starter) {
      e.preventDefault();
      onRemove(slot.id);
      return;
    }
    const arrow = ARROWS[e.key];
    if (!arrow || isBase || !canDrag) return;
    e.preventDefault();
    const step = e.shiftKey ? 5 : 1;
    // Arrows follow the screen; landscape maps screen x to −pos.y and screen y to pos.x.
    const [sx, sy] = arrow;
    const d = orient === "landscape" ? { x: sy, y: -sx } : { x: sx, y: sy };
    onMove(slot.id, { x: clampPct(pos.x + d.x * step), y: clampPct(pos.y + d.y * step) });
    onSelect(slot.id);
  }

  function handleDragEnd(_e: unknown, info: PanInfo) {
    endDrag();
    onDragActiveChange(false);
    if (!canDrag) return;
    if (isBase) {
      // Positions are locked in base: resolve the drop, then animate this token
      // back to its formation spot. (We can't use dragSnapToOrigin — our layout
      // origin is 0,0 since position is driven entirely by the x/y values.)
      onPlayerDrop(slot.id, info.point);
      snapBack();
      return;
    }
    const p = dropPos();
    if (p) onMove(slot.id, { x: clampPct(p.x), y: clampPct(p.y) });
    else snapBack(); // dropped off the pitch
  }

  return (
    <motion.div
      className={`token ${empty ? "token--empty" : "token--filled"} ${
        isBase ? "token--base" : ""
      } ${selected ? "token--selected" : ""} role-${slot.role.toLowerCase()}`}
      style={{ x, y, width: TOKEN_SIZE, height: TOKEN_SIZE }}
      data-slot={slot.id}
      role="button"
      tabIndex={frozen || (empty && !isBase) ? -1 : 0}
      aria-pressed={selected}
      aria-label={
        starter
          ? `${label}, ${effectiveRole}${number != null ? `, numéro ${number}` : ""}${sub ? `, remplaçant ${sub.name}` : ""}`
          : `Poste ${effectiveRole} vide`
      }
      aria-keyshortcuts={isBase ? "Enter Delete" : "Enter ArrowUp ArrowDown ArrowLeft ArrowRight"}
      drag={canDrag}
      dragMomentum={false}
      dragElastic={0.12}
      whileDrag={{ scale: 1.18, zIndex: 50 }}
      onPointerDown={dragHandlers.onPointerDown}
      onClick={() => {
        // A drag emits a click on release — ignore it so the selection (and its
        // heatmap) survives the drop instead of toggling off.
        if (moved.current || frozen) return;
        // Click selects (any phase) to reveal the influence heatmap; click the
        // selected token again to clear it. The roster popover stays base-only.
        toggleSelect();
      }}
      onKeyDown={handleKeyDown}
      onDragStart={() => {
        dragHandlers.onDragStart();
        onDragActiveChange(true);
        // Outside base, dragging a player reveals/keeps its influence zone.
        if (!isBase) onSelect(slot.id);
      }}
      onDrag={() => {
        if (!isBase) onDragMove(slot.id, center());
      }}
      onDragEnd={handleDragEnd}
    >
      <div className="token__disc">
        <span className="token__badge">{discPrimary}</span>
        {discSecondary != null && (
          <span className="token__number">{discSecondary}</span>
        )}
      </div>
      <div className="token__names">
        <span className="token__name">{label}</span>
        {sub && <span className="token__subname">{sub.name}</span>}
      </div>
    </motion.div>
  );
}
