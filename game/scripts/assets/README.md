# Asset pipeline

This folder turns downloaded or generated 3D models into the optimized files the game ships in `game/public/models`. It also writes the registry the game reads, `game/src/assets/catalog.json`.

The pipeline has its own `package.json` so its tools don't become game dependencies. Run `npm install` here once.

## Tools

- **glTF Transform** (MIT): cleanup, LOD simplification with meshoptimizer, Meshopt geometry compression.
- **sharp** (Apache-2.0): texture resizing and atlases.
- **toktx** from [KTX-Software](https://github.com/KhronosGroup/KTX-Software/releases) (Apache-2.0): KTX2/Basis textures. Install it and put it on your `PATH`, or pass `--toktx <path>`.
- **Ara 3D Gen** (`ara3d`, MIT): generates the people from MakeHuman's CC0 data.
- **Blender**: only needed for sources in other formats (FBX, OBJ, .blend). Export them to glTF first.

## Files

| File | What it is |
|---|---|
| `game/assets-src/catalog.source.json` | Every asset: id, category, source URL, creator, licence, raw file name, and how to process it (node to keep, normalization, LODs, atlas, tint regions). Edit this file to add an asset. |
| `game/assets-src/characters/outfits.json` | The game's outfits. |
| `game/assets-src/characters/*.ara.json` | One Ara character file per outfit, written by `characters.mjs`. Keep these in git; they rebuild the people exactly. |
| `characters.mjs` | Builds the people and the shared animation library into the raw folder. |
| `build.mjs` | Processes raw files into `public/models/<category>/<id>/lod<n>.glb` and writes `catalog.json`. |
| `inventory.mjs` | Writes `game/ASSETS.md` (inventory and licences) and the model credits in `game/CREDITS.md`. |

## Run it

```bash
cd game/scripts/assets && npm install            # once
node characters.mjs ../../assets-raw/characters  # people (about 1 minute)
node build.mjs --raw ../../assets-raw            # everything, or --only id1,id2
node inventory.mjs
```

Raw downloads go in `game/assets-raw/`, which git ignores. Each entry's `source.file` is the path inside that folder. Sketchfab models should be downloaded as "Autoconverted format (glb)".

## What build.mjs does to each asset

1. **Keep** the named node, for assets that come in a pack, and bake its parents' transforms into it.
2. **Normalize**: feet at y = 0, centred, facing +x like everything in the game, and scaled to real size (`normalize.length` or `normalize.height` in metres).
3. **Clean**: `dedup`, `prune` and `weld`. Unused material extensions are dropped. `inflate` pushes outer clothing layers out a few millimetres so they don't poke through.
4. **LODs**: one GLB per `lods[]` entry. Each entry has:
   - `ratio`: meshoptimizer simplification.
   - `atlas`: packs all materials into one texture and one draw call. Cells are sized by each texture's resolution.
   - `drop`: removes small parts, such as eyelashes.
   - `texture`: the maximum texture size.
   - `distance`: the camera distance in metres where the LOD takes over.
5. **Textures**: KTX2. ETC1S for colour, UASTC with zstd for normal maps, with mipmaps.
6. **Geometry**: `EXT_meshopt_compression`.
7. **Catalog**: records dimensions, triangles, bytes, animations, the rig's hip height (used to share clips between bodies) and tint regions.

The game decodes KTX2 with three.js's Basis transcoder (copied to `game/public/basis`) and Meshopt with three's bundled decoder. Nothing is fetched from a third party at play time.

## Surface textures

`node textures.mjs [--only id,id]` builds the tiling house and street textures listed in `game/assets-src/textures.source.json` from Poly Haven 2K originals in `game/assets-raw/textures/polyhaven/<asset>/` (`<asset>_{diff,nor_gl,arm}_2k.jpg`, plus Poly Haven's `meta.json` with the authors). Output: `game/public/textures/<id>/{color,normal,arm}.ktx2`, `game/src/render/textures.json`, and the textures section of `CREDITS.md`. Tinted textures are colour-neutralised to mid grey so the game can multiply in each house's colours.

## Foliage

`node bake-foliage.mjs [--chrome <path>] [--toktx <path>]` renders the leaf-card atlases from two Poly Haven scanned trees: Tree Small 02's leafy twigs (broadleaf) and Fir Sapling's needle sprays (conifer). It serves the repo over HTTP, opens `bake/foliage.html` in headless Chrome and takes four orthographic close-ups of each tree. Each close-up becomes one cell of a 2×2 atlas:

- **Colour with alpha.** Leaves deeper in the crown are darker. The colour under transparent texels is filled from the nearest leaves, so mip-mapped crowns don't darken in the distance.
- **Normal map.** The leaves' own orientation, in the card's tangent space.

Cell edges fade out on a noisy circle so the cards read as clumps. Output: `game/public/textures/foliage/<kind>/{color,normal}.ktx2` (UASTC) and the `foliage` section of `game/src/render/textures.json`.

The models go in `game/assets-raw/nature/ph-nature/models/<name>/` as Poly Haven's glTF downloads. Tree Small 02's leaves need an alpha mask: make `textures/tree_small_02_leaves_alpha.png` from the leaf texture's black background (black → transparent).

## Sky

The sky (`game/public/textures/sky/sky-{4k,2k}.jpg`) is Poly Haven's "Kloofendal 48d Partly Cloudy (Pure Sky)", from its 8K tonemapped JPG. Only the upper hemisphere and 4° below the horizon are kept, downscaled to 4096 and 2048 wide. `src/render/sky.ts` records where the sun is in the photo (`SKY_SUN`), so the game can turn the sky until that sun lines up with the light.

## Cars

`node cars.mjs [--only id,id] [--toktx <path>]` builds the cars listed in `game/assets-src/cars.source.json` from the Sketchfab "Autoconverted format (glb)" downloads in `game/assets-raw/cars/`. For each car it:

1. **Keeps one car.** For a pack, `node` keeps a subtree, and `body` keeps a body plus the wheels nearest to it.
2. **Bakes and turns.** It bakes all transforms into the vertices and turns the car to face +x (`forward`; "auto" lines the wheels' long axis up with x, and `flip` turns it round).
3. **Finds the wheels.** It finds wheel parts by name or material, including their parents' names. It splits axles, or all four tyres in one mesh, into corners.
4. **Fits the car.** It scales the car to its vehicle's physics wheelbase (`sim/vehicle.ts`), or to a real `length` for traffic. It puts the tyres on y = 0 and the axles' midpoint at x = 0, and records the fit (wheelbase, track, tyre radius, bounds) in the catalog.
5. **Fixes materials.**
   - See-through glass becomes tinted, alpha-blended glass.
   - Specular-glossiness materials become metal-roughness.
   - `recolor` repaints a paint texture: pixels near the paint's hue take the new colour and keep their shading.
6. **Writes two LODs.** Output: `public/models/vehicles/<id>/{body,wheel}-lod<n>.glb`. The detailed LOD is simplified to 80,000 triangles with 1024 px colour maps; the far one to about 10,000 with 256 px maps. Normal and roughness maps are half size. Far models put their plain-colour materials into one palette texture.

`seat` is where the seated driver's hips go, in the finished car's frame.

`node car-photos.mjs --url <dev server>` takes the Ridge Motors photos (`public/ui/cars/<vehicle>.webp`). Run it against `npm run game`, because it uses the dev build's test handle.

## Animals

`node animals.mjs [--only id,id] [--toktx <path>]` builds the animals listed in `game/assets-src/animals.source.json` from the Sketchfab "Autoconverted format (glb)" downloads in `game/assets-raw/animals/`. Each is a rigged, animated model. For each one it:

1. **Fixes materials.** Specular-glossiness becomes metal-roughness. Fur and hide become matte (no metal, roughness 0.85); materials matching `shiny` (eyes, noses, horseshoes) keep their own.
2. **Fixes the rig for three.js.** It moves skinned meshes to the scene root with no transform, and rewrites nodes mirrored on every axis as an x-only mirror (they drew upside down).
3. **Keeps the clips the game uses.** `clips` maps the roles idle, walk, trot, run and eat to the source's clip names. It renames each clip to its role, takes its root motion out (recording how far it travels), and drops the other clips with their keyframes.
4. **Trims.** `drop` removes nodes by name and `dropMaterials` removes parts by material (fur cards, teeth). It keeps only the UV sets the materials use. `recolor` repaints a texture's hue.
5. **Simplifies and compresses.** It simplifies to `triangles`, writes KTX2 textures of at most `texture` px (1024 by default) and compresses the meshes.
6. **Records it.** Output: `public/models/animals/<id>.glb`, with a catalog entry (category "animals", kind "animal") that holds the roles, clips, size and seat.

The game sizes each model at load time (`src/models/animalModels.tsx`): it poses the idle, turns the model to face +x from `forward`, scales it to `size` (length nose to tail, or height) and puts its feet on y = 0. It picks the clip nearest the animal's speed and matches the legs to the ground (`speeds`, or the clip's root motion). A model without a walk clip gets a procedural `gait` on its leg bones. `seat` is where a rider's hips go, in the sized model's frame.
