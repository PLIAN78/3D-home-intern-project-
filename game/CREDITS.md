# Credits and licences

Everything in *Caivan: Build It!* is free to use, modify and ship.

## Assets

| Asset | Source | Licence |
| --- | --- | --- |
| "Park" HDRI (sky lighting and reflections) | [Poly Haven](https://polyhaven.com/), bundled by [`@pmndrs/assets`](https://github.com/pmndrs/assets) | CC0 |
| Painted textures (lumber, OSB, logs, standing-seam metal, shop interiors, water ripples; and the grass, asphalt, concrete, dirt, bark and leaf cards shown until the scanned ones load) | Generated in code: `src/render/textures.ts`, `src/render/architecture.ts` | Part of this repo |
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
| Realistic Animated Bear 3D Model | [WildMesh 3D](https://sketchfab.com/WildMesh_3D) | CC-BY-4.0 | https://sketchfab.com/3d-models/realistic-animated-bear-3d-model-bffc3c87d2d148ff8533e1cc8a11c9f1 |
| Realistic Animated Doe 3D Model | [WildMesh 3D](https://sketchfab.com/WildMesh_3D) | CC-BY-4.0 | https://sketchfab.com/3d-models/realistic-animated-doe-3d-model-b6172618aa304473a4cf7b9246c0a218 |
| African Elephant Bull - Rigged & Animated | [Animal Animator](https://sketchfab.com/animalanimator) | CC-BY-4.0 | https://sketchfab.com/3d-models/african-elephant-bull-rigged-animated-436483857ce84c77bd0f6c76fb3d4d2d |
| Realistic Animated Elk 3D Model | [WildMesh 3D](https://sketchfab.com/WildMesh_3D) | CC-BY-4.0 | https://sketchfab.com/3d-models/realistic-animated-elk-3d-model-787834f9caa2474d9f1814b807c072d7 |
| Fennec Fox - 97-Bone Rig, Fur, Teeth & Anims | [Animal Animator](https://sketchfab.com/animalanimator) | CC-BY-4.0 | https://sketchfab.com/3d-models/fennec-fox-97-bone-rig-fur-teeth-anims-99e7abf896d04077ae504ab232925f54 |
| Goat | [GerardoA400](https://sketchfab.com/GerardoA400) | CC-BY-4.0 | https://sketchfab.com/3d-models/goat-5d7431517b634f4e9e8c0f3729cd9c59 |
| Hare (animated) | [bluekiwi.dog](https://sketchfab.com/bluekiwi.dog) | CC-BY-4.0 | https://sketchfab.com/3d-models/hare-animated-948938cd237d49a9868662213fa05543 |
| Horse | [henrysteve973](https://sketchfab.com/henrysteve973) | CC-BY-4.0 | https://sketchfab.com/3d-models/horse-a6f860e43e364619bccb174a1ac7d0c9 |
| Generic passenger car pack | [comrade1280](https://sketchfab.com/comrade1280) | CC-BY-4.0 | https://sketchfab.com/3d-models/generic-passenger-car-pack-20f9af9b8a404d5cb022ac6fe87f21f5 |
| Fictional supercar - V12 Goblin | [ollitei](https://sketchfab.com/ollitei) | CC-BY-4.0 | https://sketchfab.com/3d-models/fictional-supercar-v12-goblin-0a20e49ad5774d778567cb5c3f345786 |
| IRON HOWL V8 | [dark_igorek](https://sketchfab.com/dark_igorek) | CC-BY-4.0 | https://sketchfab.com/3d-models/iron-howl-v8-47a361137a3749858d21b2ce8bcbe21e |
| Orion Skylark GT | [dark_igorek](https://sketchfab.com/dark_igorek) | CC-BY-4.0 | https://sketchfab.com/3d-models/orion-skylark-gt-b1cc3110ed6e41248b0ccadb28e41e54 |
| Retro coupe | [zhe_kan](https://sketchfab.com/zhe_kan) | CC-BY-4.0 | https://sketchfab.com/3d-models/retro-coupe-b356898aa8e246fd9c59f6b8abd36791 |
| FREE Concept Car 002 - public domain (CC0) | [unityfan777](https://sketchfab.com/unityfan777) | CC0-1.0 | https://sketchfab.com/3d-models/free-concept-car-002-public-domain-cc0-090898c41395478d9dc4dea261944581 |
| Shared people animations | [CMU Graphics Lab Motion Capture Database, retargeted by Ara 3D Gen](https://github.com/olatunde85/3d-gen) | CMU mocap: free to use, including commercially (not resold on its own) | http://mocap.cs.cmu.edu |
| 40 people (Arjun, Site crew 0, Site crew 1, …) | [Generated with Ara 3D Gen from MakeHuman assets](https://github.com/makehumancommunity) | CC0-1.0 | https://github.com/olatunde85/3d-gen |

The cars are changed for the game: resized to its vehicles, simplified, split into body and wheels, and some repainted.

The animals are changed for the game: resized to their species, simplified, with fewer animations; the red fox is a recoloured fennec fox, without its fur cards.

The people are generated with [Ara 3D Gen](https://github.com/olatunde85/3d-gen) (MIT) from MakeHuman's CC0 assets; their animations are from the [CMU Graphics Lab Motion Capture Database](http://mocap.cs.cmu.edu) (free to use, not to be resold on its own; created with funding from NSF EIA-0196217).
<!-- assets:end -->

## Caivan home designs

The finished homes on the Caivan Ridge streets are modelled on Caivan's published elevations for The Conservancy (Barrhaven, Ottawa): The Chesley, The Newbury, The Paisley, The Copperstone, The Ironridge, The Stonehaven and The Perfect Townhome (caivan.com). Caivan's renderings and floor plans were used as visual references only; none of them ship with the game.

<!-- textures:start -->
## Surface textures

Photo-scanned tiling textures from Poly Haven, all CC0, processed by `scripts/assets/textures.mjs` (resized, colour-neutralised where tinted, KTX2).

| Texture | Author | Licence | Used for | Source |
| --- | --- | --- | --- | --- |
| Exterior Wall Cladding 02 | Charlotte Baglioni | CC0 | brick-red: Red clay brick (Wray B, Copperstone B, Stonehaven A, Newbury B) | https://polyhaven.com/a/exterior_wall_cladding_02 |
| Brick Wall 10 | Dimitrios Savva | CC0 | brick-dark: Charcoal-brown brick (Wray A, Chesley A plinths) | https://polyhaven.com/a/brick_wall_10 |
| Brick Wall 11 | Rob Tuytel | CC0 | brick-buff: Modern long brick, tinted grey, buff or white (Wray D, Copperstone D, Ironridge D) | https://polyhaven.com/a/brick_wall_11 |
| White Sandstone Bricks | Rob Tuytel | CC0 | stone-light: Light ashlar stone veneer (Ironridge C, Paisley C, Copperstone D) | https://polyhaven.com/a/white_sandstone_bricks |
| Rock Wall 08 | Amal Kumar | CC0 | stone-dark: Grey ledgestone veneer (Paisley D, Chesley C, Stonehaven D) | https://polyhaven.com/a/rock_wall_08 |
| Exterior Wall Cladding 03 | Charlotte Baglioni | CC0 | siding-lap: Horizontal lap siding | https://polyhaven.com/a/exterior_wall_cladding_03 |
| White Planks Clean | Rob Tuytel | CC0 | siding-vertical: Vertical siding / board and batten | https://polyhaven.com/a/white_planks_clean |
| Grey Roof 01 | Rob Tuytel | CC0 | roof-shingle: Architectural asphalt shingles | https://polyhaven.com/a/grey_roof_01 |
| Plywood | Rob Tuytel | CC0 | sheathing: Plywood sheathing and subfloor on homes being framed | https://polyhaven.com/a/plywood |
| Asphalt 02 | Rob Tuytel | CC0 | asphalt: Road asphalt | https://polyhaven.com/a/asphalt_02 |
| Concrete Floor 02 | Rob Tuytel | CC0 | concrete: Broom-finished concrete: driveways, walks, steps | https://polyhaven.com/a/concrete_floor_02 |
| Concrete Pavement | Charlotte Baglioni | CC0 | sidewalk: Sidewalk slabs | https://polyhaven.com/a/concrete_pavement |
| Concrete Pavers | Amal Kumar | CC0 | pavers: Interlocking pavers | https://polyhaven.com/a/concrete_pavers |
| Brown Mud Dry | Rob Tuytel | CC0 | dirt: Graded soil on construction lots | https://polyhaven.com/a/brown_mud_dry |
| Leafy Grass | Charlotte Baglioni | CC0 | lawn: Lawn | https://polyhaven.com/a/leafy_grass |
| Gravel Floor 02 | Jenelle van Heerden, Dimitrios Savva | CC0 | gravel: Gravel | https://polyhaven.com/a/gravel_floor_02 |
| Bark Brown 02 | Rob Tuytel | CC0 | bark-broadleaf: Bark on broadleaf trunks | https://polyhaven.com/a/bark_brown_02 |
| Pine Bark | Dimitrios Savva | CC0 | bark-conifer: Bark on conifers | https://polyhaven.com/a/pine_bark |
| Forest Ground 01 | Rob Tuytel | CC0 | forest-floor: Leaf litter and moss under the woods | https://polyhaven.com/a/forrest_ground_01 |
| Concrete Floor Worn 001 | Dimitrios Savva, Rico Cilliers | CC0 | concrete-worn: Weathered concrete: sidewalks, driveways, curbs, walls and the north-shore paving | https://polyhaven.com/a/concrete_floor_worn_001 |
| Aerial Grass Rock | Rob Tuytel | CC0 | fields: Grassland seen from a distance: the hills and fields | https://polyhaven.com/a/aerial_grass_rock |
| Rock Ground 02 | Rob Tuytel | CC0 | rock-ground: Stony ground on steep slopes and the summit; boulders | https://polyhaven.com/a/rock_ground_02 |
<!-- textures:end -->

## Trees and sky

| Asset | Author | Licence | Used for | Source |
| --- | --- | --- | --- | --- |
| Tree Small 02 | Rico Cilliers | CC0 | Broadleaf foliage: leafy twigs rendered into the leaf-card atlas (`scripts/assets/bake-foliage.mjs`) | https://polyhaven.com/a/tree_small_02 |
| Fir Sapling | Rob Tuytel, Rico Cilliers | CC0 | Conifer foliage: needle sprays rendered into the leaf-card atlas | https://polyhaven.com/a/fir_sapling |
| Kloofendal 48d Partly Cloudy (Pure Sky) | Greg Zaal, Jarod Guest | CC0 | The sky you see (upper hemisphere, cropped and downscaled) | https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky |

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
