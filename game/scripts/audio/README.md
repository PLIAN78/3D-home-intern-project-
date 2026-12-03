# Audio pipeline

`build.mjs` turns the recordings in `game/assets-raw/audio/` (not in git) into what the game plays, as listed in `game/assets-src/audio/sounds.source.json`:

- **Music** → `public/audio/music/<id>.mp3`: silence trimmed, loudness-normalised (two-pass EBU R128) to −20 LUFS, true peak −2 dBTP, MP3 VBR (`-q:a 6`).
- **Ambience** → `public/audio/ambience/<id>.mp3`: a stretch of each recording made into a seamless loop (its tail crossfaded into its head), levelled to −22 dBFS RMS.
- **Effects** → `public/audio/sfx/<bank>/<n>.mp3`: each recording trimmed to the sound (onset to −45 dB decay, capped at the bank's `max`), faded, and levelled so its loudest 50 ms sit at −16 dBFS (peaks under −1 dBFS), so the variants of a bank match. Swim strokes are cut from longer water recordings at their strongest bursts.
- `src/audio/catalog.json` (what the game loads), and the audio sections of `CREDITS.md` and `ASSETS.md`.

```sh
node game/scripts/audio/build.mjs                  # everything (about a minute)
node game/scripts/audio/build.mjs --only=swim,bird # some ids; the rest is kept from the catalog
```

Needs `ffmpeg` with libmp3lame on the PATH; no npm packages.

## The recordings

Every source is CC0. Download them into `game/assets-raw/audio/` with this layout (archives unpacked):

| Folder | From |
| --- | --- |
| `oga/music/` | The eight tracks on their OpenGameArt pages (see `sources` in the spec): Contemplation.mp3, calm_track-loop.ogg, Just you and me_2.mp3, Serenade.wav, Frets.mp3, Slow Stride Loop_0.ogg, 155 November_snow-33_tape_leveled.mp3, 013_Another_August_0.mp3 |
| `oga/ambience/` | Forest_Ambience.mp3, wind1.wav, VistulaShort_0.mp3, gatve Varniu_2.ogg, birdchirping071414_0.mp3, and the `wave_0*` FLACs from "Water waves" (transitking) and "Beach ocean waves" (jasinski) |
| `oga/ezwa/` | `ezwa-water_splash.7z`, unpacked (water_splash-01…06.flac) |
| `oga/fantozzi/` | `Fantozzi-footsteps.7z`, the `flac/` folder |
| `oga/kdd/` | `[kdd]DifferentSteps_0.zip`, unpacked |
| `oga/peludo/` | splash1_0.wav, splash2_0.wav |
| `kenney-impact/` | Kenney's Impact Sounds, the `Audio/` folder |
| `kenney-rpg/` | Kenney's RPG Audio, the `Audio/` folder |

## In the game

- `src/core/audio.ts`: the context and the mixer (effects, ambience and music buses under the master volume), and the saved volume and music settings.
- `src/audio/sounds.ts`: banks (random variant, small pitch and level variation) and looping ambience voices. Decoded files are trimmed to their audible span, since browsers differ on whether they drop the MP3 encoder's padding.
- `src/audio/music.ts`: the shuffled playlist, streamed through an `<audio>` element with fades and a quiet spell between tracks.
- `src/audio/WorldSounds.tsx`: footsteps by surface (`src/world/surfaces.ts`), timed to the walk and run animations; jump, landing, swim strokes, splashes; ambience by where you are.
