import { useEffect, useState } from "react";

/**
 * Scenes from around the game (rendered in the game, public/ui/scenes), for
 * the title and loading screens: each one drifts slowly in close, like a
 * camera flying over, then fades into the next.
 */
export const SCENES = [
  { file: "ui/scenes/ridge.webp", caption: "Caivan Ridge" },
  { file: "ui/scenes/campus.webp", caption: "University of Vataloo" },
  { file: "ui/scenes/downtown.webp", caption: "Downtown Owawa" },
  { file: "ui/scenes/airport.webp", caption: "Owawa Regional Airport" },
  { file: "ui/scenes/lake.webp", caption: "Heron Lake" },
  { file: "ui/scenes/plaza.webp", caption: "Vataloo campus plaza" },
];
const url = (file: string) => import.meta.env.BASE_URL + file;

/** Seconds each scene shows for. */
const EVERY = 7;
/** The scene on screen: the loading screen carries on from where the title left off. */
let current = 0;

export function Scenery({ caption = true }: { caption?: boolean }) {
  const [shown, setShown] = useState({ now: current, was: -1 });
  useEffect(() => {
    // Fetch them all up front, so each one is ready when its turn comes.
    for (const s of SCENES) new Image().src = url(s.file);
    const id = window.setInterval(() => {
      setShown((v) => {
        current = (v.now + 1) % SCENES.length;
        return { now: current, was: v.now };
      });
    }, EVERY * 1000);
    return () => window.clearInterval(id);
  }, []);
  return (
    <div className="scenery" aria-hidden="true">
      {SCENES.map((s, k) => (
        // The drift runs while a scene shows and while it fades out (the same animation, so it carries on), and starts over when it comes back.
        <div key={k} className={`scene${k === shown.now ? " now" : k === shown.was ? " was" : ""}`} style={{ backgroundImage: `url(${url(s.file)})` }} />
      ))}
      {caption && <p className="scene-caption">{SCENES[shown.now].caption}</p>}
    </div>
  );
}
