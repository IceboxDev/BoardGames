// A real dice throw for Wrapped's dice slides: ivory dice with rounded edges
// and engraved digits, lit like the lamplit table, thrown by a physics
// engine. Each die's throw is simulated to rest BEFORE it is shown; its
// digit is then printed on whichever face ended up on top (turned to read
// from the viewer), and the recorded throw is played back. So the throw is
// real physics and still always lands on the right number.
//
// Plain three.js + cannon-es (no React): `mountDice` owns one WebGL canvas
// for all the slide's dice and returns a disposer.

import diceFontUrl from "@fontsource-variable/fraunces/files/fraunces-latin-soft-normal.woff2?url";
import * as CANNON from "cannon-es";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

export type DiceOptions = {
  digits: string[];
  /** Seed for the throws, so a slide throws the same way each time. */
  seed: string;
  /** Show the dice at rest at once (reduced motion). */
  still: boolean;
  /** Seconds before the first die is thrown; each next one 0.18 s later. */
  delay?: number;
  /**
   * The throw's impacts (seconds from its first frame, impact speed), called
   * as the throw starts playing, so the scene sounds them on time.
   */
  onImpacts?: (hits: readonly Impact[]) => void;
};

/** A die striking the table or another die. */
export type Impact = { at: number; speed: number };

const SIZE = 1;
const STEP = 1 / 120;
const MAX_STEPS = 120 * 6;
// The headline serif, but its own copy: Wrapped loads Fraunces with the
// optical-size axis, which at a die's ~350 px picks the display cut with
// hairline strokes that vanish once engraved. This file pins the text cut and
// adds the soft (rounded) axis, so the digits stay solid and friendly.
const FONT = '"Wrapped Dice", Georgia, serif';
let diceFont: Promise<unknown> | null = null;
function loadDiceFont(): Promise<unknown> {
  diceFont ??= new FontFace("Wrapped Dice", `url(${diceFontUrl})`, { weight: "100 900" })
    .load()
    .then((face) => document.fonts.add(face))
    .catch(() => undefined);
  return diceFont;
}
const INK = "#1c1510";

/** A small seeded PRNG (mulberry32 over a string hash). */
function rng(seed: string): () => number {
  let h = 1779033703;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Frame = { p: THREE.Vector3; q: THREE.Quaternion };

/**
 * All the dice thrown together from off the left edge of the table: they
 * fly, bounce, knock into each other and roll to rest. Returns each die's
 * recorded path, sorted left to right by where it stopped, or null if a die
 * came to rest cocked or the dice didn't end up as a readable row.
 */
function simulateThrow(
  n: number,
  random: () => number,
  strict: boolean,
): { paths: Frame[][]; hits: Impact[] } | null {
  const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -32, 0) });
  world.allowSleep = true;
  const dieMat = new CANNON.Material("die");
  const feltMat = new CANNON.Material("felt");
  world.addContactMaterial(
    new CANNON.ContactMaterial(dieMat, feltMat, { friction: 0.42, restitution: 0.42 }),
  );
  world.addContactMaterial(
    new CANNON.ContactMaterial(dieMat, dieMat, { friction: 0.2, restitution: 0.55 }),
  );
  const plane = (pos: CANNON.Vec3, axis: CANNON.Vec3, angle: number) => {
    const b = new CANNON.Body({ mass: 0, material: feltMat, shape: new CANNON.Plane() });
    b.position.copy(pos);
    b.quaternion.setFromAxisAngle(axis, angle);
    world.addBody(b);
  };
  // The floor and a tray wide enough that its walls stay out of sight.
  plane(new CANNON.Vec3(0, 0, 0), new CANNON.Vec3(1, 0, 0), -Math.PI / 2);
  plane(new CANNON.Vec3(0, 0, -7), new CANNON.Vec3(0, 1, 0), 0);
  plane(new CANNON.Vec3(0, 0, 5), new CANNON.Vec3(0, 1, 0), Math.PI);
  plane(new CANNON.Vec3(-10, 0, 0), new CANNON.Vec3(0, 1, 0), Math.PI / 2);
  plane(new CANNON.Vec3(10, 0, 0), new CANNON.Vec3(0, 1, 0), -Math.PI / 2);

  const h = SIZE / 2;
  const r = (a: number, b: number) => a + random() * (b - a);
  const bodies = Array.from({ length: n }, (_, i) => {
    const die = new CANNON.Body({
      mass: 1,
      material: dieMat,
      shape: new CANNON.Box(new CANNON.Vec3(h, h, h)),
      linearDamping: 0.1,
      angularDamping: 0.18,
      sleepSpeedLimit: 0.12,
      sleepTimeLimit: 0.3,
    });
    // Out of one hand: close together, off the left edge, a little high.
    die.position.set(r(-6.6, -6.1) - i * 0.15, r(2.2, 2.8) + i * 0.9, r(-1.4, 0.4) + i * 0.25);
    die.velocity.set(r(7.5, 9.5), r(1, 3), r(-1.2, 1));
    die.angularVelocity.set(r(-18, 18), r(-10, 10), r(-18, 18));
    die.quaternion.setFromEuler(r(0, 6.28), r(0, 6.28), r(0, 6.28));
    world.addBody(die);
    return die;
  });

  // Every real knock, for the sound: impact speed along the contact normal.
  const hits: Impact[] = [];
  let step = 0;
  for (const die of bodies) {
    die.addEventListener("collide", (e: { contact: CANNON.ContactEquation }) => {
      const speed = Math.abs(e.contact.getImpactVelocityAlongNormal());
      if (speed > 1.2) hits.push({ at: step * STEP, speed });
    });
  }

  const paths: Frame[][] = bodies.map(() => []);
  for (let i = 0; i < MAX_STEPS; i++) {
    step = i;
    world.step(STEP);
    bodies.forEach((d, k) => {
      paths[k].push({
        p: new THREE.Vector3(d.position.x, d.position.y, d.position.z),
        q: new THREE.Quaternion(d.quaternion.x, d.quaternion.y, d.quaternion.z, d.quaternion.w),
      });
    });
    if (i > 60 && bodies.every((d) => d.sleepState === CANNON.Body.SLEEPING)) break;
  }
  const up = new THREE.Vector3(0, 1, 0);
  const end = (path: Frame[]) => path[path.length - 1];
  const flat = paths.every((p) =>
    FACE_NORMALS.some((nn) => nn.clone().applyQuaternion(end(p).q).dot(up) > 0.995),
  );
  if (!flat) return null;
  paths.sort((x, y) => end(x).p.x - end(y).p.x);
  if (strict) {
    // A readable row: each die clearly right of the last, not far behind it.
    for (let k = 1; k < n; k++) {
      const a = end(paths[k - 1]).p;
      const b = end(paths[k]).p;
      if (b.x - a.x < 1.15 || b.x - a.x > 2.6 || Math.abs(b.z - a.z) > 0.9) return null;
    }
  }
  return { paths, hits };
}

/** BoxGeometry's group order: +x, −x, +y, −y, +z, −z. */
const FACE_NORMALS = [
  new THREE.Vector3(1, 0, 0),
  new THREE.Vector3(-1, 0, 0),
  new THREE.Vector3(0, 1, 0),
  new THREE.Vector3(0, -1, 0),
  new THREE.Vector3(0, 0, 1),
  new THREE.Vector3(0, 0, -1),
];

/**
 * Which way each face's texture points "up" in the die's own space, fitted
 * from the geometry's UVs (v increases towards a texture's top).
 */
function textureUps(geo: THREE.BufferGeometry): THREE.Vector3[] {
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  const index = geo.index;
  return geo.groups.map((g, face) => {
    const n = FACE_NORMALS[face];
    const a = Math.abs(n.x) > 0.5 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    const b = n.clone().cross(a);
    // Least-squares fit of v = c0 + c1·(p·a) + c2·(p·b) over the face.
    const m = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    const y = [0, 0, 0];
    const p = new THREE.Vector3();
    for (let k = g.start; k < g.start + g.count; k++) {
      const i = index ? index.getX(k) : k;
      p.fromBufferAttribute(pos, i);
      if (p.dot(n) < 0.49) continue; // only the flat part of the face
      const row = [1, p.dot(a), p.dot(b)];
      const v = uv.getY(i);
      for (let r = 0; r < 3; r++) {
        y[r] += row[r] * v;
        for (let c = 0; c < 3; c++) m[r * 3 + c] += row[r] * row[c];
      }
    }
    const inv = new THREE.Matrix3().fromArray(m).transpose().invert();
    const c = new THREE.Vector3(...y).applyMatrix3(inv);
    return a.multiplyScalar(c.y).add(b.multiplyScalar(c.z)).normalize();
  });
}

/** Signed angle (radians, about `axis`) that turns `from` onto `to`. */
function angleAbout(from: THREE.Vector3, to: THREE.Vector3, axis: THREE.Vector3): number {
  const f = from.clone().projectOnPlane(axis).normalize();
  const t = to.clone().projectOnPlane(axis).normalize();
  return Math.atan2(f.clone().cross(t).dot(axis), f.dot(t));
}

/** The engraved face: an ivory colour map and a matching bump map. */
function faceTextures(digit: string, turn: number, anisotropy: number, scale = 0.68) {
  const S = 512;
  const make = () => {
    const c = document.createElement("canvas");
    c.width = c.height = S;
    return c;
  };
  const drawDigit = (ctx: CanvasRenderingContext2D) => {
    ctx.save();
    ctx.translate(S / 2, S / 2);
    ctx.rotate(turn);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `900 ${S * scale}px ${FONT}`;
    ctx.fillText(digit, 0, S * 0.03);
    // 6 and 9 carry a bar beneath them, as real dice do.
    if (digit === "6" || digit === "9")
      ctx.fillRect(-S * scale * 0.16, S * scale * 0.44, S * scale * 0.32, S * scale * 0.05);
    ctx.restore();
  };

  const color = make();
  const cc = color.getContext("2d") as CanvasRenderingContext2D;
  const g = cc.createRadialGradient(S * 0.4, S * 0.35, S * 0.05, S / 2, S / 2, S * 0.75);
  g.addColorStop(0, "#f2e6cc");
  g.addColorStop(1, "#ddcba6");
  cc.fillStyle = g;
  cc.fillRect(0, 0, S, S);
  // A faint grain, so the ivory isn't plastic-flat.
  const r = rng(`grain-${digit}`);
  for (let i = 0; i < 2200; i++) {
    cc.fillStyle = `rgba(120,96,60,${r() * 0.05})`;
    cc.fillRect(r() * S, r() * S, 1.5, 1.5);
  }
  cc.fillStyle = INK;
  drawDigit(cc);

  const bump = make();
  const bc = bump.getContext("2d") as CanvasRenderingContext2D;
  bc.fillStyle = "#fff";
  bc.fillRect(0, 0, S, S);
  bc.filter = "blur(3px)";
  bc.fillStyle = "#000";
  drawDigit(bc);

  const map = new THREE.CanvasTexture(color);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = anisotropy;
  const bumpMap = new THREE.CanvasTexture(bump);
  bumpMap.anisotropy = anisotropy;
  return { map, bumpMap };
}

/** Throws the dice into `host` (a sized element). Returns the disposer. */
export async function mountDice(host: HTMLElement, opts: DiceOptions): Promise<() => void> {
  await loadDiceFont();

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.style.width = "100%";
  renderer.domElement.style.height = "100%";
  renderer.domElement.style.display = "block";
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = env;
  scene.environmentIntensity = 0.8;

  // The table lamp: a warm key from above-left, a cool fill, a rim behind.
  const key = new THREE.DirectionalLight("#ffe2b0", 2.6);
  key.position.set(-3, 9, 3);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.radius = 6;
  key.shadow.bias = -0.0005;
  const cam = key.shadow.camera;
  key.shadow.mapSize.set(2048, 2048);
  cam.left = -10;
  cam.right = 10;
  cam.top = 10;
  cam.bottom = -10;
  scene.add(key);
  const fill = new THREE.DirectionalLight("#9fb4ff", 0.35);
  fill.position.set(5, 3, 4);
  scene.add(fill);
  const rim = new THREE.DirectionalLight("#ffd9a0", 0.9);
  rim.position.set(2, 4, -6);
  scene.add(rim);

  // Only the shadow is drawn on the table; the room shows through.
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(30, 30),
    new THREE.ShadowMaterial({ color: "#000", opacity: 0.62 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const n = opts.digits.length;
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 100);

  const geometry = new RoundedBoxGeometry(SIZE, SIZE, SIZE, 6, 0.14);
  const ups = textureUps(geometry);
  const anisotropy = renderer.capabilities.getMaxAnisotropy();
  const random = rng(opts.seed);
  const disposables: { dispose(): void }[] = [geometry, env, pmrem, renderer];

  let result: { paths: Frame[][]; hits: Impact[] } | null = null;
  for (let t = 0; t < 40 && !result; t++) result = simulateThrow(n, random, true);
  for (let t = 0; t < 20 && !result; t++) result = simulateThrow(n, random, false);
  const thrown =
    result?.paths ??
    opts.digits.map((_, i) => [
      { p: new THREE.Vector3((i - (n - 1) / 2) * 1.5, SIZE / 2, 0), q: new THREE.Quaternion() },
    ]);

  // Centre the table on where the dice stopped.
  const ends = thrown.map((p) => p[p.length - 1].p);
  const mid = ends
    .reduce((acc, e) => acc.add(e), new THREE.Vector3())
    .divideScalar(n)
    .setY(0);
  for (const path of thrown) for (const f of path) f.p.sub(mid);
  const xs = ends.map((e) => e.x);
  const zs = ends.map((e) => e.z);
  const spread = Math.max(
    Math.max(...xs) - Math.min(...xs),
    (Math.max(...zs) - Math.min(...zs)) * 1.6,
  );

  // The camera: wide over the table while the dice fly, then it moves in on
  // the result. Both shots look down the same steep angle.
  const view = new THREE.Vector3(0, 7.4, 4.2).normalize();
  const close = { at: new THREE.Vector3(0, 0.2, 0.15), dist: Math.max(4.6, 2.3 * (spread + 1.3)) };
  const wide = { at: new THREE.Vector3(-1.2, 0, -0.4), dist: Math.max(9.5, close.dist + 4) };
  const aim = (at: THREE.Vector3, dist: number) => {
    camera.position.copy(at).addScaledVector(view, dist);
    camera.lookAt(at);
  };
  aim(close.at, close.dist);

  const dice = thrown.map((path, i) => {
    const digit = opts.digits[i];
    const end = path[path.length - 1];
    // Print each face so it reads upright from the final shot: the top
    // face's up points away from the camera, the sides' up points skywards.
    const toCam = new THREE.Vector3().subVectors(camera.position, end.p).setY(0).normalize();
    const away = toCam.clone().negate();
    const d = Number(digit) || 0;
    const others = [1, 3, 5, 7, 9].map((k) => String((d + k) % 10));
    const worldUp = new THREE.Vector3(0, 1, 0);
    let other = 0;
    const materials = FACE_NORMALS.map((normal, face) => {
      const wn = normal.clone().applyQuaternion(end.q);
      const wu = ups[face].clone().applyQuaternion(end.q);
      const top = wn.dot(worldUp) > 0.9;
      const want = top ? away : worldUp;
      // Turning the drawing by θ on the canvas turns it −θ about the normal.
      const turn = -angleAbout(wu, want, wn);
      const label = top ? digit : others[other++ % others.length];
      const { map, bumpMap } = faceTextures(label, turn, anisotropy, top ? 0.68 : 0.46);
      disposables.push(map, bumpMap);
      const mat = new THREE.MeshPhysicalMaterial({
        map,
        bumpMap,
        bumpScale: 3,
        roughness: 0.34,
        clearcoat: 0.7,
        clearcoatRoughness: 0.22,
      });
      disposables.push(mat);
      return mat;
    });
    const mesh = new THREE.Mesh(geometry, materials);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.visible = opts.still;
    scene.add(mesh);
    return { mesh, path };
  });
  const start = opts.delay ?? 0;
  const rollTime = Math.max(...dice.map((d) => d.path.length)) * STEP;
  const ZOOM = 1.1;
  const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
  const follow = new THREE.Vector3();
  const shot = new THREE.Vector3();

  /** Where the camera is `t` seconds into the throw. */
  const film = (t: number) => {
    if (opts.still) return aim(close.at, close.dist);
    // While rolling: wide, drifting a little after the dice.
    follow.set(0, 0, 0);
    for (const d of dice) follow.add(d.mesh.position);
    follow.divideScalar(n).setY(0);
    const roll = Math.min(1, Math.max(0, t / rollTime));
    shot.copy(wide.at).lerp(follow, 0.6 * Math.min(1, roll * 3));
    const z = ease(Math.min(1, Math.max(0, (t - rollTime + 0.25) / ZOOM)));
    aim(shot.lerp(close.at, z), wide.dist + (close.dist - wide.dist) * z);
  };

  const place = (at: number) => {
    const t = at - start;
    const k = opts.still ? Number.POSITIVE_INFINITY : Math.floor(t / STEP);
    for (const d of dice) {
      d.mesh.visible = k >= 0;
      const f = d.path[Math.max(0, Math.min(d.path.length - 1, k))];
      d.mesh.position.copy(f.p);
      d.mesh.quaternion.copy(f.q);
    }
    film(Math.max(0, t));
    return !opts.still && t < rollTime - 0.25 + ZOOM;
  };

  const resize = () => {
    const { clientWidth: w, clientHeight: h } = host;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
  };
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  resize();

  renderer.compile(scene, camera);
  let frame = 0;
  const began = performance.now();
  // The sound of the throw, timed from the first frame.
  if (result && !opts.still)
    opts.onImpacts?.(result.hits.map((h) => ({ at: start + h.at, speed: h.speed })));
  const tick = () => {
    const moving = place((performance.now() - began) / 1000);
    renderer.render(scene, camera);
    if (moving) frame = requestAnimationFrame(tick);
  };
  tick();

  return () => {
    cancelAnimationFrame(frame);
    observer.disconnect();
    for (const d of disposables) d.dispose();
    renderer.forceContextLoss();
    renderer.domElement.remove();
  };
}
