// Takes the dealership's photos of the cars: each vehicle that has a realistic
// model is driven onto a quiet spot in the running game, photographed from
// the front three-quarter view, and saved as public/ui/cars/<vehicle>.webp
// (the Ridge Motors panel shows them).
//
//   npm run game                                   # in the repo root, then:
//   node car-photos.mjs [--url http://localhost:5173/] [--only car,super]
//
// Uses the dev build's test handle (window.__game), so point it at `npm run
// game`, not a production build. Rendering is the game's own: sky, sun,
// shadows and post-processing, so the photo is what the player will see.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";
import sharp from "sharp";

const here = dirname(fileURLToPath(import.meta.url));
const game = resolve(here, "../..");
const arg = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const URL_ = arg("--url", "http://localhost:5173/");
const ONLY = arg("--only")?.split(",");
const CHROME = arg("--chrome", process.env.CHROME ?? "/usr/bin/google-chrome");
const OUT = join(game, "public/ui/cars");

const catalog = JSON.parse(readFileSync(join(game, "src/assets/catalog.json"), "utf8")).assets;
const vehicles = Object.values(catalog)
  .filter((e) => e.kind === "vehicle" && e.vehicle && e.fit && !e.id.startsWith("dev-"))
  .map((e) => e.vehicle)
  .filter((v) => !ONLY || ONLY.includes(v));
if (!vehicles.length) throw new Error("no car models in catalog.json (run cars.mjs first)");

// The spot: the Ridge Motors lot, the car angled toward the camera with the street and houses behind.
const SPOT = { x: 226, z: 32, heading: -1.0 };
const VIEW = { yaw: 2.0, pitch: 0.14, distance: 0.95 };
const W = 1280, H = 800;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
  protocolTimeout: 900000,
});
const page = await browser.newPage();
await page.setViewport({ width: W, height: H });
await page.goto(URL_, { waitUntil: "domcontentloaded", timeout: 300000 });
await page.waitForSelector("button.title-start", { timeout: 300000 });
await sleep(4000);
// Load every car's detailed model before the town starts (it loads much faster here than mid-game).
await page.evaluate(async (ids) => {
  const L = await import("/src/assets/loader.ts");
  await Promise.all(ids.flatMap((id) => [L.loadLod(id, 0, 99), L.loadLod(`${id}-wheel`, 0, 99)]));
}, Object.values(catalog).filter((e) => e.kind === "vehicle" && e.vehicle && vehicles.includes(e.vehicle)).map((e) => e.id));
await page.click("button.title-start");
await sleep(6000);
// Only the 3D view in the photo.
await page.addStyleTag({ content: "body * { visibility: hidden !important; } .stage canvas { visibility: visible !important; }" });
mkdirSync(OUT, { recursive: true });

for (const id of vehicles) {
  await page.evaluate(
    async (id, spot, view) => {
      const g = window.__game;
      const { useSimVersion } = await import("/src/core/simVersion.ts");
      const sim = g.host.sim;
      sim.exit();
      // Park every other vehicle well out of the picture, on the ground.
      const { groundAt } = await import("/src/world/terrain.ts");
      Object.entries(sim.vehicles).forEach(([other, v], i) => {
        const x = spot.x + 60 + i * 12, z = spot.z + 80;
        if (other !== id) v.place(x, z, 0, groundAt(x, z));
      });
      sim.spawnVehicle(id, spot.x, spot.z, spot.heading);
      useSimVersion.getState().bump();
      sim.enterVehicle(id);
      sim.teleport(spot.x, spot.z, 0, spot.heading);
      Object.assign(g.runtime, { cameraYaw: spot.heading + view.yaw, cameraPitch: view.pitch, cameraDistance: view.distance });
      // An empty car, like a dealer's photo: hide the driver.
      clearInterval(window.__hideDriver);
      window.__hideDriver = setInterval(() => {
        g.scene.getObjectByName(`vehicle-${id}`)?.getObjectByName("driver")?.traverse((o) => {
          if (o.isMesh) o.visible = false;
        });
      }, 100);
    },
    id,
    SPOT,
    VIEW,
  );
  // Let the model's detailed LOD load, the car settle on its springs and the camera arrive.
  await sleep(14000);
  // Where the car is on screen: its model's bounds (from the catalog fit), projected.
  const rect = await page.evaluate(async (id) => {
    const g = window.__game, car = g.scene.getObjectByName(`vehicle-${id}`), cam = g.camera;
    const { CAR_FOR, modelPlace } = await import("/src/models/carModels.tsx");
    const entry = CAR_FOR[id], place = modelPlace(id, entry);
    const [lo, hi] = entry.fit.box;
    const p = car.position.clone();
    const min = [Infinity, Infinity], max = [-Infinity, -Infinity];
    car.updateMatrixWorld(true);
    for (let i = 0; i < 8; i++) {
      p.set((i & 1 ? hi : lo)[0] + place.body[0], (i & 2 ? hi : lo)[1] + place.body[1], (i & 4 ? hi : lo)[2]).applyMatrix4(car.matrixWorld).project(cam);
      min[0] = Math.min(min[0], p.x), min[1] = Math.min(min[1], p.y), max[0] = Math.max(max[0], p.x), max[1] = Math.max(max[1], p.y);
    }
    return { x0: (min[0] + 1) / 2, x1: (max[0] + 1) / 2, y0: (1 - max[1]) / 2, y1: (1 - min[1]) / 2 };
  }, id);
  const shot = await page.screenshot({ type: "png" });
  if (process.env.DEBUG_PHOTOS) {
    writeFileSync(join(OUT, `${id}-full.png`), shot);
    console.log(id, JSON.stringify(rect));
  }
  // Crop to the car at 16:9 with a margin round it, and save at 2x the panel's 160 x 90.
  const cxp = ((rect.x0 + rect.x1) / 2) * W, cyp = ((rect.y0 + rect.y1) / 2) * H;
  let cw = Math.max((rect.x1 - rect.x0) * W * 1.25, (((rect.y1 - rect.y0) * H * 1.45) * 16) / 9);
  cw = Math.round(Math.min(W, Math.max(320, cw)));
  const ch = Math.round((cw * 9) / 16);
  const left = Math.round(Math.min(W - cw, Math.max(0, cxp - cw / 2))), top = Math.round(Math.min(H - ch, Math.max(0, cyp - ch * 0.55)));
  const out = join(OUT, `${id}.webp`);
  await sharp(shot)
    .extract({ left, top, width: cw, height: ch })
    .resize(480, 270)
    .webp({ quality: 82 })
    .toFile(out);
  console.log(`${id}: ${out}`);
}
await browser.close();
