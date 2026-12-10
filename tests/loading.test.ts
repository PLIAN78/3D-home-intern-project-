import { describe, expect, it } from "vitest";
import { CALM, FRAMES, MAX_WAIT, MIN_SHOWN, startTrack, stepTrack } from "../game/src/ui/loadingProgress";

describe("loading screen", () => {
  it("counts only the loads since it came up, and its bar never goes back", () => {
    const t = startTrack(0, 40);
    expect(stepTrack(t, { finished: 40, waiting: 10 }, 0, 0.1).progress).toBe(0);
    const half = stepTrack(t, { finished: 45, waiting: 5 }, 0, 0.5).progress;
    expect(half).toBeCloseTo(0.46, 2);
    // More requests arrive as the town sets itself up: the bar holds rather than shrinking.
    expect(stepTrack(t, { finished: 46, waiting: 20 }, 0, 0.6).progress).toBe(half);
  });

  it("waits for the world to draw, then for a calm moment with nothing urgent waiting", () => {
    const t = startTrack(0, 0);
    // Everything loaded, but the world hasn't drawn yet.
    expect(stepTrack(t, { finished: 30, waiting: 0 }, 0, 2).ready).toBe(false);
    expect(stepTrack(t, { finished: 30, waiting: 0 }, FRAMES, 2.1).ready).toBe(false);
    // A late request restarts the calm.
    expect(stepTrack(t, { finished: 30, waiting: 1 }, FRAMES, 2.1 + CALM).ready).toBe(false);
    expect(stepTrack(t, { finished: 31, waiting: 0 }, FRAMES, 3).ready).toBe(false);
    const done = stepTrack(t, { finished: 31, waiting: 0 }, FRAMES, 3 + CALM);
    expect(done).toEqual({ progress: 1, ready: true });
  });

  it("stays up long enough not to flash, and gives up waiting after a while", () => {
    const quick = startTrack(0, 0);
    stepTrack(quick, { finished: 0, waiting: 0 }, FRAMES, 0.1);
    expect(stepTrack(quick, { finished: 0, waiting: 0 }, FRAMES, CALM + 0.1).ready).toBe(MIN_SHOWN <= CALM + 0.1);
    expect(stepTrack(quick, { finished: 0, waiting: 0 }, FRAMES, MIN_SHOWN).ready).toBe(true);

    const slow = startTrack(0, 0);
    expect(stepTrack(slow, { finished: 3, waiting: 50 }, FRAMES, MAX_WAIT - 1).ready).toBe(false);
    expect(stepTrack(slow, { finished: 3, waiting: 50 }, FRAMES, MAX_WAIT).ready).toBe(true);
  });
});
