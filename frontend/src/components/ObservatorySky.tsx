import { useEffect, useState } from "react";
import ImmersiveGalaxy from "./ImmersiveGalaxy";

export default function ObservatorySky() {
  const [reduced, setReduced] = useState(
    () =>
      window.matchMedia(
        "(prefers-reduced-motion: reduce)",
      ).matches,
  );

  useEffect(() => {
    const media = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    );

    const update = () => {
      setReduced(media.matches);
    };

    media.addEventListener("change", update);

    return () => {
      media.removeEventListener("change", update);
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="
        pointer-events-none
        absolute inset-0
        overflow-hidden
        bg-black
      "
    >
      <div className="t-sky">
        <ImmersiveGalaxy
          reducedMotion={reduced}
          quiet
        />
      </div>

      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse at center, transparent 35%, rgba(0,0,0,0.28) 100%)",
        }}
      />
    </div>
  );
}