import { useState } from "react";
import type { View } from "./ViewTabs";

const SEEN_KEY = "tactica11.tips";

// One tip per view, shown the first time that view is opened (the short
// onboarding only covers the big picture). "Compris" dismisses it for good.
const TIPS: Record<View, { title: string; body: string }> = {
  pitch: {
    title: "Compo",
    body: "Glisse un joueur du vivier vers un poste, ou clique sur un poste pour le choisir dans la liste. En attaque et en défense, déplace librement les joueurs (flèches au clavier, ⇧ pour un grand pas) et clique sur l'un d'eux pour voir sa zone d'influence.",
  },
  roster: {
    title: "Effectif",
    body: "Importe un CSV, charge un club depuis OpenFootballBase ou ajoute tes joueurs un par un. Le bouton « Infos » ajoute tes propres colonnes (pied, note…). L'effectif est partagé par toutes les compos du projet.",
  },
  setpiece: {
    title: "Phase arrêtée",
    body: "Crée un corner ou un coup franc, place tes titulaires puis dessine les courses. Début, Intermédiaire et Fin s'enchaînent en animation avec le curseur sous la liste.",
  },
  sequence: {
    title: "Séquence",
    body: "Découpe une action en étapes. Choisis un outil en haut : son mode d'emploi s'affiche sous le terrain. Lance l'aperçu, puis exporte la vidéo depuis Partager.",
  },
};

function readSeen(): View[] {
  try {
    const v = JSON.parse(localStorage.getItem(SEEN_KEY) ?? "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

export default function ViewTip({ view }: { view: View }) {
  const [seen, setSeen] = useState<View[]>(readSeen);
  if (seen.includes(view)) return null;
  const tip = TIPS[view];

  const dismiss = () => {
    const next = [...seen, view];
    setSeen(next);
    try {
      localStorage.setItem(SEEN_KEY, JSON.stringify(next));
    } catch {
      // storage unavailable — the tip just shows again next time, harmless
    }
  };

  return (
    <aside className={`view-tip view-tip--${view} glass`} aria-label={`Astuce : ${tip.title}`}>
      <h2 className="view-tip__title">Astuce · {tip.title}</h2>
      <p className="view-tip__body">{tip.body}</p>
      <button type="button" className="btn view-tip__ok" onClick={dismiss}>
        Compris
      </button>
    </aside>
  );
}
