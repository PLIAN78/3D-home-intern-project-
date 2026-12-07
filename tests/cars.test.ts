import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CATALOG } from "../game/src/assets/catalog";
import { CAR_FOR, CAR_MODELS, carPhoto, modelPlace, trafficModel, type CarEntry } from "../game/src/models/carModels";
import { VEHICLES, type VehicleId } from "../game/src/sim/vehicle";

const PUBLIC = join(import.meta.dirname, "../game/public");
const source = JSON.parse(readFileSync(join(import.meta.dirname, "../game/assets-src/cars.source.json"), "utf8")) as {
  cars: { id: string; vehicle?: string; source: { license: string; url: string; creator: string } }[];
};

describe("realistic cars", () => {
  it("ship no pipeline test models", () => {
    expect(Object.keys(CATALOG).filter((id) => id.startsWith("dev-"))).toEqual([]);
    expect(source.cars.filter((c) => c.id.startsWith("dev-")).map((c) => c.id)).toEqual([]);
  });

  it("are CC0 or CC BY, with a source and creator", () => {
    for (const c of source.cars) {
      expect(c.source.license, c.id).toMatch(/^(CC0|CC-BY-4\.0)/);
      expect(c.source.url, c.id).toMatch(/^https:\/\//);
      expect(c.source.creator, c.id).toBeTruthy();
    }
  });

  for (const e of CAR_MODELS as CarEntry[]) {
    it(`${e.id}: body and wheel files exist, and the fit is a real car's`, () => {
      const wheel = CATALOG[e.wheel];
      expect(wheel, "wheel entry").toBeTruthy();
      for (const l of [...e.lods, ...wheel.lods]) expect(existsSync(join(PUBLIC, l.file)), l.file).toBe(true);
      const f = e.fit;
      expect(f.wheelbase).toBeGreaterThan(2.2);
      expect(f.wheelbase).toBeLessThan(3.8);
      expect(f.radius).toBeGreaterThan(0.28);
      expect(f.radius).toBeLessThan(0.55);
      expect(f.track).toBeGreaterThan(0.6);
      expect(f.track).toBeLessThan(1.1);
      const [min, max] = f.box;
      expect(max[0] - min[0], "length").toBeGreaterThan(3.4);
      expect(max[0] - min[0], "length").toBeLessThan(6.4);
      expect(min[1], "tyres on the ground").toBeGreaterThan(-0.05);
      expect(Math.abs(max[2] + min[2]), "centred across").toBeLessThan(0.12);
    });
  }

  for (const [id, e] of Object.entries(CAR_FOR) as [VehicleId, CarEntry][]) {
    it(`${id}: the model sits on the chassis's ground, wheels in reach of the physics wheels`, () => {
      const spec = VEHICLES[id];
      const p = modelPlace(id, e);
      const sag = spec.suspensionRest * 0.72;
      // At rest the physics wheel's bottom is the ground: hub (wheelY − sag) minus its radius.
      const ground = spec.wheelY - sag - spec.wheelRadius;
      expect(p.body[1]).toBeCloseTo(ground, 5);
      // Model wheels at rest: hub y − sag (the suspension's rest travel) − radius is the same ground.
      for (const h of p.hubs) expect(h[1] - sag - e.fit.radius).toBeCloseTo(ground, 5);
      // The wheelbase matches the physics, so the wheels turn where the car pivots.
      expect(p.hubs[0][0] - p.hubs[2][0]).toBeCloseTo(spec.wheelFront - spec.wheelRear, 1);
      expect(Math.abs(p.hubs[0][2] - spec.track), "track within 25 cm of the physics").toBeLessThan(0.25);
      // Rolling speed matches: model wheel angle × its radius = physics angle × the physics radius.
      expect(p.spinScale * e.fit.radius).toBeCloseTo(spec.wheelRadius, 5);
    });

    it(`${id}: the dealership has its photo`, () => {
      expect(carPhoto(id)).toBe(`/ui/cars/${id}.webp`);
      expect(existsSync(join(PUBLIC, `ui/cars/${id}.webp`))).toBe(true);
    });
  }

  it("traffic gets everyday cars, pickups and a police car", () => {
    if (!CAR_MODELS.length) return;
    for (let n = 0; n < 12; n++) {
      const car = trafficModel("car", n)!;
      expect(car.tags).toContain("traffic");
      expect(car.tags).not.toContain("pickup");
    }
    expect(trafficModel("truck", 0)!.tags).toContain("pickup");
    expect(trafficModel("police", 0)!.tags).toContain("police");
  });
});
