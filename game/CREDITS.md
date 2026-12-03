# Credits and licences

Everything in *Caivan: Build It!* is free to use, modify and ship.

## Assets

| Asset | Source | Licence |
| --- | --- | --- |
| "Park" HDRI (sky lighting and reflections) | [Poly Haven](https://polyhaven.com/), bundled by [`@pmndrs/assets`](https://github.com/pmndrs/assets) | CC0 |
| All textures (grass, asphalt, concrete, dirt, bark, lumber, siding, shingles, OSB, brick, logs, standing-seam metal, shop interiors, water ripples, leaf cards) | Generated in code: `src/render/textures.ts`, `src/render/architecture.ts` | Part of this repo |
| Models not yet replaced by the asset library (vehicles, buildings, animals, trees, street furniture), and the stand-ins shown while models load and with `?classic` | Built in code: `src/models/`, `src/world/` | Part of this repo |
| Interface icons | Drawn as SVG in code: `src/ui/icons.tsx` | Part of this repo |
| Map | Painted in code from the game's own map data: `src/ui/mapRender.ts` | Part of this repo |
| Houses at each construction stage, Plan 36 | Home Studio's own geometry (`lib/geometry`, `components/viewer`) | Part of this repo |
| Interface sounds, engines and sirens | Synthesised in code with Web Audio: `src/core/sfx.ts`, `src/core/engineSound.ts` | Part of this repo |
| Music, ambience, footsteps and other recorded sounds | CC0 recordings, listed under *Music and sounds* below | CC0 |

<!-- assets:start -->
## 3D models

| Model | Creator | Licence | Source |
| --- | --- | --- | --- |
| Shared people animations | [CMU Graphics Lab Motion Capture Database, retargeted by Ara 3D Gen](https://github.com/olatunde85/3d-gen) | CMU mocap: free to use, including commercially (not resold on its own) | http://mocap.cs.cmu.edu |
| 40 people (Arjun, Site crew 0, Site crew 1, …) | [Generated with Ara 3D Gen from MakeHuman assets](https://github.com/makehumancommunity) | CC0-1.0 | https://github.com/olatunde85/3d-gen |

The people are generated with [Ara 3D Gen](https://github.com/olatunde85/3d-gen) (MIT) from MakeHuman's CC0 assets; their animations are from the [CMU Graphics Lab Motion Capture Database](http://mocap.cs.cmu.edu) (free to use, not to be resold on its own; created with funding from NSF EIA-0196217).
<!-- assets:end -->

<!-- audio:start -->
## Music and sounds

Every recording is CC0 (public domain); the authors are credited anyway, as most of them ask. Processed by `scripts/audio/build.mjs` (trimmed, levelled, looped, MP3).

| Recording | Author | Licence | Used for | Source |
| --- | --- | --- | --- | --- |
| Contemplation | Joth | CC0 | music | https://opengameart.org/content/contemplation-0 |
| Just You and Me | Pro Sensory (Alex McCulloch) | CC0 | music | https://opengameart.org/content/just-you-and-me-guitar |
| Slow Stride | isaiah658 | CC0 | music | https://opengameart.org/content/slow-stride |
| Serenade | Pro Sensory (Alex McCulloch) | CC0 | music | https://opengameart.org/content/serenade-guitar |
| Another August | The Cynic Project / cynicmusic.com / pixelsphere.org | CC0 | music | https://opengameart.org/content/another-august |
| Calm Track | pmiller | CC0 | music | https://opengameart.org/content/calm-track |
| Frets | Pro Sensory (Alex McCulloch) | CC0 | music | https://opengameart.org/content/frets |
| November Snow | The Cynic Project / cynicmusic.com / pixelsphere.org | CC0 | music | https://opengameart.org/content/november-snow |
| Forest Ambience | TinyWorlds | CC0 | ambience (forest) | https://opengameart.org/content/forest-ambience |
| Wind | Luke.RUSTLTD | CC0 | ambience (wind) | https://opengameart.org/content/wind1 |
| Sea and river wave sounds | RandomMind | CC0 | ambience (water) | https://opengameart.org/content/sea-and-river-wave-sounds |
| High traffic road sounds | IgnasD | CC0 | ambience (traffic) | https://opengameart.org/content/high-traffic-road-sounds |
| Impact Sounds | Kenney (kenney.nl) | CC0 | step-grass, step-concrete, step-floor, step-carpet, land, land-hard | https://kenney.nl/assets/impact-sounds |
| Different steps on wood, stone, leaves, gravel and mud | TinyWorlds | CC0 | step-leaves, step-boards | https://opengameart.org/content/different-steps-on-wood-stone-leaves-gravel-and-mud |
| Fantozzi's footsteps (grass/sand and stone) | Fantozzi | CC0 | step-stone, step-sand | https://opengameart.org/content/fantozzis-footsteps-grasssand-stone |
| RPG Audio | Kenney (kenney.nl) | CC0 | step-dirt, jump | https://kenney.nl/assets/rpg-audio |
| 6 short water splashes | ezwa (cut by qubodup, from pdsounds.org) | CC0 | step-water, drip | https://opengameart.org/content/6-short-water-splashes |
| Water waves | transitking | CC0 | swim | https://opengameart.org/content/water-waves |
| Water splash and sand footsteps | Peludo | CC0 | splash | https://opengameart.org/content/water-splash-and-sand-footsteps |
| Beach ocean waves | jasinski | CC0 | shore-wave | https://opengameart.org/content/beach-ocean-waves |
| Bird chirping sounds | syncopika | CC0 | bird | https://opengameart.org/content/bird-chirping-sounds |

- Just You and Me: Attribution appreciated: Alex McCulloch.
- Serenade: Attribution appreciated: Alex McCulloch.
- Frets: Attribution appreciated: Alex McCulloch.
- Water splash and sand footsteps: The author asks games to reference their itch.io page, which the source page doesn't link; credited here by name and source page.

Engines, sirens and the interface blips are still synthesised in code (`src/core/sfx.ts`, `src/core/engineSound.ts`).
<!-- audio:end -->

## Libraries

| Library | Licence |
| --- | --- |
| three.js | MIT |
| @react-three/fiber, @react-three/drei | MIT |
| @dimforge/rapier3d-compat (Rapier physics) | Apache-2.0 |
| postprocessing | Zlib |
| @react-three/postprocessing | MIT |
| n8ao (ambient occlusion, via @react-three/postprocessing) | ISC |
| zustand | MIT |
| React | MIT |
| Vite | MIT |

## Design references (no code copied)

- pmndrs/ecctrl (MIT): character and vehicle controllers on Rapier
- swift502/Sketchbook (MIT): entering and leaving vehicles in a third-person sandbox
- Three.js Journey, "Realistic render"; al-ro's grass; Codrops "fluffiest grass"
