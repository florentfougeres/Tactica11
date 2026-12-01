import { useEffect, useState } from "react";
import Modal from "./Modal";
import Icon, { type IconName } from "./Icon";

interface Props {
  onClose: () => void;
}

interface Step {
  icon: IconName;
  title: string;
  body: string;
}

// Three screens on first launch (reopenable from the “?” button). The details
// of each view come as a one-time tip when it is first opened (ViewTip).
const STEPS: Step[] = [
  {
    icon: "pitch",
    title: "Compose ton onze",
    body: "Choisis un système, glisse tes joueurs du vivier vers le terrain, puis règle les positions en base, attaque et défense. Tout reste sur ton appareil.",
  },
  {
    icon: "play",
    title: "Raconte l'action",
    body: "Phase arrêtée pour les corners et coups francs, Séquence pour animer une action étape par étape et l'exporter en vidéo MP4.",
  },
  {
    icon: "share",
    title: "Partage",
    body: "Le menu Partager crée un visuel avec le Studio, un lien, une image PNG ou un fichier .json. Le bouton « ? » rouvre cette présentation.",
  },
];

export default function Onboarding({ onClose }: Props) {
  const [i, setI] = useState(0);
  const last = i === STEPS.length - 1;
  const step = STEPS[i];

  const next = () => (last ? onClose() : setI((n) => n + 1));
  const prev = () => setI((n) => Math.max(0, n - 1));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") next();
      else if (e.key === "ArrowLeft") prev();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [i]);

  return (
    <Modal label="Présentation de Tactica11" className="onboard" onClose={onClose}>
      <button className="modal__close" onClick={onClose} aria-label="Fermer">
        <Icon name="close" />
      </button>

      <div className="onboard__hero" aria-hidden="true">
        <Icon name={step.icon} size={34} />
      </div>
      <div className="onboard__body">
        <h2 className="onboard__title">{step.title}</h2>
        <p className="onboard__text">{step.body}</p>
      </div>

      <div className="onboard__dots" role="tablist" aria-label="Étapes">
        {STEPS.map((s, n) => (
          <button
            key={s.title}
            role="tab"
            aria-selected={n === i}
            aria-label={`Étape ${n + 1} : ${s.title}`}
            className={`onboard__dot ${n === i ? "is-active" : ""}`}
            onClick={() => setI(n)}
          />
        ))}
      </div>

      <div className="onboard__nav">
        {i > 0 ? (
          <button className="btn" onClick={prev}>
            Précédent
          </button>
        ) : (
          <button className="btn onboard__skip" onClick={onClose}>
            Passer
          </button>
        )}
        <span className="onboard__count">
          {i + 1} / {STEPS.length}
        </span>
        <button className="btn btn--primary" onClick={next}>
          {last ? "Commencer" : "Suivant"}
        </button>
      </div>
    </Modal>
  );
}
