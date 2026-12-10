import { useEffect, useMemo, useRef, useState } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Environment as DreiEnvironment, Sky } from "@react-three/drei";
import park from "@pmndrs/assets/hdri/park.exr";
import * as THREE from "three";
import { tracked } from "../assets/loader";
import { runtime } from "../core/runtime";
import { useQuality } from "../render/quality";
import { SKY_BELOW, skyYaw } from "../render/sky";

/** Afternoon sun from the north-west: lights the Sales Centre front and the streets you drive down. */
export const SUN = new THREE.Vector3(-0.5, 0.7, -0.52).normalize();
/** Horizon haze colour, shared by fog and the distant hills. */
export const HAZE = "#c9d6e2";

/**
 * Daylight, the physically based way:
 * - a photographed sky for the background (PhotoSky), turned so its sun is where
 *   the shadows say it is, with a Preetham sky until it loads;
 * - image-based lighting from a CC0 Poly Haven HDRI ("park", bundled by
 *   @pmndrs/assets), so paint, glass and water reflect a real outdoor scene;
 * - one sun casting soft shadows from a 4K shadow map that follows the player;
 * - distance fog matched to the horizon (aerial perspective).
 */
const q = new URLSearchParams(typeof location === "undefined" ? "" : location.search);
/**
 * Fill light in the shade comes from a soft sky dome (SkyDome below) rather
 * than the park HDRI, whose saturated blue turned white trim lavender and
 * charcoal siding navy; `?hdri` brings the HDRI back. `?env=` and `?hemi=`
 * override the intensities, for tuning.
 */
const SKY_ENV = !q.has("hdri");
const ENV_INTENSITY = Number(q.get("env") ?? (SKY_ENV ? 0.85 : 0.18));
const HEMI_INTENSITY = Number(q.get("hemi") ?? (SKY_ENV ? 0.5 : 1.15));

/**
 * The light the world reflects and is filled by (image-based lighting): a soft
 * dome of sky, brighter and warmer toward the horizon and the sun, over sunlit
 * grass and paving. Kept close to neutral, like a camera's daylight white
 * balance, so shade reads as shade rather than blue.
 */
function SkyDome() {
  const geometry = useMemo(() => {
    const g = new THREE.SphereGeometry(50, 48, 24);
    const pos = g.getAttribute("position");
    const col = new Float32Array(pos.count * 3);
    const zenith = new THREE.Color("#8fa9c6"), horizon = new THREE.Color("#e4e7e6"), ground = new THREE.Color("#7c7963"), sunGlow = new THREE.Color("#fff3dd");
    const c = new THREE.Color();
    const dir = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      dir.set(pos.getX(i), pos.getY(i), pos.getZ(i)).normalize();
      const y = dir.y;
      if (y >= 0) c.copy(horizon).lerp(zenith, Math.pow(y, 0.6));
      else c.copy(horizon).lerp(ground, Math.min(1, -y * 4));
      // A broad warm glow toward the sun.
      const toSun = Math.max(0, dir.dot(SUN));
      c.lerp(sunGlow, Math.pow(toSun, 6) * 0.6);
      col[i * 3] = c.r;
      col[i * 3 + 1] = c.g;
      col[i * 3 + 2] = c.b;
    }
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    return g;
  }, []);
  return (
    <mesh geometry={geometry}>
      <meshBasicMaterial vertexColors side={THREE.BackSide} toneMapped={false} />
    </mesh>
  );
}

/**
 * The sky you see: a photographed partly cloudy sky (Poly Haven's "Kloofendal
 * 48d Partly Cloudy (Pure Sky)", CC0), its upper hemisphere wrapped round the
 * camera and turned so the photo's sun sits where the shadows say it is. Below
 * a few degrees it fades into the haze that the fog and far hills use. The
 * photo is already a finished image, so its colours are run backwards through
 * the ACES curve (PostFX) to come out on screen as photographed.
 */
const SKY_VERT = `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * viewMatrix * vec4(position + cameraPosition, 1.0);
}`;
const SKY_FRAG = `
uniform sampler2D uSky;
uniform float uYaw;
uniform vec3 uHaze;
varying vec3 vDir;
// Inverse of the fitted ACES curve (Narkowicz), so ACES maps the photo back to itself.
vec3 unAces(vec3 y) {
  y = min(y, vec3(0.8));
  vec3 A = y * 2.43 - 2.51, B = y * 0.59 - 0.03, C = y * 0.14;
  return (-B - sqrt(max(B * B - 4.0 * A * C, 0.0))) / (2.0 * A);
}
void main() {
  vec3 d = normalize(vDir);
  float elev = asin(clamp(d.y, -1.0, 1.0));
  float u = fract((atan(d.z, d.x) - uYaw) / 6.2831853 + 0.5);
  float v = 1.0 - (1.5707963 - elev) / (1.5707963 + ${SKY_BELOW.toFixed(5)});
  vec3 photo = unAces(texture2D(uSky, vec2(u, max(v, 0.002))).rgb);
  gl_FragColor = vec4(mix(photo, uHaze, smoothstep(0.14, -0.005, d.y)), 1.0);
  #include <colorspace_fragment>
}`;

function PhotoSky({ high }: { high: boolean }) {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          uSky: { value: null as THREE.Texture | null },
          uYaw: { value: skyYaw(SUN) },
          uHaze: { value: new THREE.Color(HAZE) },
        },
        vertexShader: SKY_VERT,
        fragmentShader: SKY_FRAG,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
      }),
    [],
  );
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let alive = true;
    void tracked(new THREE.TextureLoader().loadAsync(`${import.meta.env.BASE_URL}textures/sky/${high ? "sky-4k" : "sky-2k"}.jpg`)).then((t) => {
      if (!alive) return t.dispose();
      t.colorSpace = THREE.SRGBColorSpace;
      t.wrapS = THREE.RepeatWrapping;
      t.minFilter = THREE.LinearFilter; // no mips: the seam where the panorama wraps would show a line
      t.generateMipmaps = false;
      const old = material.uniforms.uSky.value as THREE.Texture | null;
      material.uniforms.uSky.value = t;
      old?.dispose();
      setReady(true);
    }, (e) => console.warn("sky texture failed to load", e));
    return () => {
      alive = false;
    };
  }, [high, material]);
  return ready ? (
    <mesh material={material} frustumCulled={false} renderOrder={-1000}>
      <sphereGeometry args={[4000, 64, 32]} />
    </mesh>
  ) : (
    <Sky distance={4500} sunPosition={[SUN.x, SUN.y, SUN.z]} turbidity={6} rayleigh={1.1} mieCoefficient={0.0045} mieDirectionalG={0.86} />
  );
}

export function GameEnvironment() {
  const light = useRef<THREE.DirectionalLight>(null);
  const scene = useThree((s) => s.scene);
  const target = useMemo(() => new THREE.Object3D(), []);
  const high = useQuality((s) => s.level === "high");
  const span = high ? 70 : 50;

  useEffect(() => {
    scene.add(target);
    const l = light.current;
    if (l) {
      const cam = l.shadow.camera;
      cam.left = -span;
      cam.right = span;
      cam.top = span;
      cam.bottom = -span;
      cam.near = 1;
      cam.far = 400;
      cam.updateProjectionMatrix();
      l.target = target;
    }
    return () => {
      scene.remove(target);
    };
  }, [scene, target, span]);

  useFrame(() => {
    const l = light.current;
    if (!l) return;
    const b = runtime.body;
    // Centre the shadow map a little ahead of the camera and snap it to shadow texels so edges don't shimmer.
    const texel = (span * 2) / l.shadow.mapSize.x;
    const ax = b.x + Math.cos(runtime.cameraYaw) * span * 0.35;
    const az = b.z + Math.sin(runtime.cameraYaw) * span * 0.35;
    const x = Math.round(ax / texel) * texel;
    const z = Math.round(az / texel) * texel;
    target.position.set(x, 0, z);
    target.updateMatrixWorld();
    l.position.set(x + SUN.x * 200, SUN.y * 200, z + SUN.z * 200);
  });

  return (
    <>
      <PhotoSky high={high} />
      <fog attach="fog" args={[HAZE, 140, 980]} />
      {SKY_ENV ? (
        <DreiEnvironment frames={1} resolution={128} environmentIntensity={ENV_INTENSITY}>
          <SkyDome />
        </DreiEnvironment>
      ) : (
        <DreiEnvironment files={park} environmentIntensity={ENV_INTENSITY} />
      )}
      <hemisphereLight args={["#eef0f2", "#857a5c", HEMI_INTENSITY]} />
      <directionalLight
        ref={light}
        intensity={3.6}
        color="#ffeed6"
        castShadow
        shadow-mapSize={high ? [4096, 4096] : [2048, 2048]}
        shadow-bias={-0.0002}
        shadow-normalBias={0.035}
        shadow-radius={3}
      />
    </>
  );
}
