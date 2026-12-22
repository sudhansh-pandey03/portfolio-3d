import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import gsap from "gsap";

const ACCENT = new THREE.Color("#22c55e");
const INK = "#1d1b16";

/** Three hard light bands: the cartoon look. */
export function toonRamp(): THREE.DataTexture {
  const t = new THREE.DataTexture(new Uint8Array([90, 170, 255]), 3, 1, THREE.RedFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
}

/** Inverted-hull outline: a slightly larger back-facing ink copy behind each part. */
export function outline(mesh: THREE.Mesh, width = 0.035) {
  const mat = new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide });
  const hull = new THREE.Mesh(mesh.geometry, mat);
  mesh.geometry.computeBoundingSphere();
  const r = mesh.geometry.boundingSphere?.radius ?? 1;
  hull.scale.setScalar(1 + width / r);
  hull.raycast = () => {};
  mesh.add(hull);
  return mesh;
}

/**
 * The hero character: a small AI agent that watches the cursor, blinks, smiles when you hover something clickable,
 * and spins when you click it. Built from primitives, so there are no model files to load.
 */
export class Bot {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(28, 1, 0.1, 50);
  private root = new THREE.Group();
  private head = new THREE.Group();
  private body = new THREE.Group();
  private eyes = new THREE.Group();
  private eyeL: THREE.Mesh;
  private eyeR: THREE.Mesh;
  private mouth: THREE.Mesh;
  private antennaTip: THREE.Mesh;
  private tipMat: THREE.MeshBasicMaterial;
  private eyeMat: THREE.MeshBasicMaterial;
  private pointer = { x: 0, y: 0 };
  private look = { x: 0, y: 0 };
  /** 0 = neutral, 1 = happy */
  readonly mood = { happy: 0, power: 0, blink: 1 };
  /** 0..1 scroll progress through the hero */
  scroll = 0;
  private visible = true;
  private raf = 0;
  private last = 0;
  private time = 0;
  private canvas: HTMLCanvasElement;
  private reduced: boolean;
  private spinning = false;
  private ray = new THREE.Raycaster();
  private hitTargets: THREE.Object3D[] = [];

  constructor(canvas: HTMLCanvasElement, reduced: boolean) {
    this.canvas = canvas;
    this.reduced = reduced;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
    this.renderer.setClearColor(0x000000, 0);
    // ---------------------------------------------------------------- materials (toon)
    const ramp = toonRamp();
    const toon = (color: string) => new THREE.MeshToonMaterial({ color, gradientMap: ramp });
    const shell = toon("#fff8ea");
    const graphite = toon("#2b2a33");
    const glass = toon("#1d1b16");
    const accentSolid = toon("#ffd23f");
    const torsoMat = toon("#5aa9ff");
    this.eyeMat = new THREE.MeshBasicMaterial({ color: ACCENT.clone().multiplyScalar(0.05) });
    this.tipMat = new THREE.MeshBasicMaterial({ color: "#ff7aa2" });

    // ---------------------------------------------------------------- head
    const skull = outline(new THREE.Mesh(new RoundedBoxGeometry(1.72, 1.42, 1.42, 8, 0.4), shell), 0.05);
    const visor = new THREE.Mesh(new RoundedBoxGeometry(1.38, 0.84, 0.14, 6, 0.14), glass);
    visor.position.z = 0.66;
    this.eyeL = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.17, 8, 20), this.eyeMat);
    this.eyeR = this.eyeL.clone();
    this.eyeL.position.set(-0.27, 0.04, 0);
    this.eyeR.position.set(0.27, 0.04, 0);
    this.eyes.add(this.eyeL, this.eyeR);
    this.eyes.position.z = 0.745;
    this.mouth = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.022, 8, 32, Math.PI), this.eyeMat);
    this.mouth.rotation.z = Math.PI;
    this.mouth.position.set(0, -0.2, 0.745);
    this.mouth.scale.setScalar(0.001);

    const earGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.18, 40);
    const ringGeo = new THREE.TorusGeometry(0.16, 0.025, 10, 40);
    for (const side of [-1, 1]) {
      const ear = outline(new THREE.Mesh(earGeo, graphite), 0.03);
      ear.rotation.z = Math.PI / 2;
      ear.position.x = side * 0.9;
      const ring = outline(new THREE.Mesh(ringGeo, accentSolid), 0.02);
      ring.rotation.y = Math.PI / 2;
      ring.position.x = side * 1.0;
      this.head.add(ear, ring);
    }
    const stalk = outline(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.38, 12), graphite), 0.02);
    stalk.position.y = 0.88;
    this.antennaTip = outline(new THREE.Mesh(new THREE.SphereGeometry(0.09, 24, 16), this.tipMat), 0.025);
    this.antennaTip.position.y = 1.1;
    this.head.add(skull, visor, this.eyes, this.mouth, stalk, this.antennaTip);
    this.head.position.y = 0.35;

    // ---------------------------------------------------------------- body
    const neck = outline(new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.32, 0.36, 32), graphite), 0.03);
    neck.position.y = -0.5;
    // the torso runs off the bottom of the frame
    const torso = outline(new THREE.Mesh(new RoundedBoxGeometry(2.6, 3.2, 1.3, 8, 0.6), torsoMat), 0.06);
    torso.position.y = -2.25;
    const strip = new THREE.Mesh(new RoundedBoxGeometry(0.7, 0.1, 0.04, 2, 0.03), new THREE.MeshBasicMaterial({ color: "#ffd23f" }));
    strip.position.set(0, -1.05, 0.68);
    const collar = outline(new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.06, 12, 48), shell), 0.02);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = -0.66;
    this.body.add(neck, torso, strip, collar);

    this.root.add(this.body, this.head);
    this.scene.add(this.root);
    this.hitTargets = [skull, visor];

    // ---------------------------------------------------------------- light
    const key = new THREE.DirectionalLight("#ffffff", 2.2);
    key.position.set(3, 4, 5);
    this.scene.add(key, new THREE.AmbientLight("#ffffff", 0.9));

    this.resize();
    window.addEventListener("resize", () => this.resize());
    window.addEventListener("pointermove", (e) => {
      this.pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
      this.pointer.y = -((e.clientY / window.innerHeight) * 2 - 1);
    });
    window.addEventListener("pointerdown", (e) => this.maybeSpin(e));
    new IntersectionObserver(([en]) => {
      this.visible = en.isIntersecting;
      if (this.visible) this.start();
    }).observe(canvas);
    document.addEventListener("visibilitychange", () => !document.hidden && this.start());
    this.scheduleBlink();
  }

  private resize() {
    const r = this.canvas.getBoundingClientRect();
    const w = Math.max(1, r.width);
    const h = Math.max(1, r.height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, w < 820 ? 1.5 : 2));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // frame the head and shoulders; narrow screens need more distance to fit the width
    const mobile = w < 820;
    const fitH = mobile ? 6.2 : 5.2;
    const fitW = mobile ? 4.4 : 3.6;
    const halfTan = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const dist = Math.max(fitH / 2 / halfTan, fitW / 2 / (halfTan * this.camera.aspect));
    this.camera.position.set(0, 0.25, dist);
    this.camera.lookAt(0, -0.05, 0);
    this.camera.updateProjectionMatrix();
    this.root.position.y = mobile ? 1.35 : 0.75;
  }

  /** Eyes light up, the antenna flickers, then settles. */
  powerOn(): gsap.core.Timeline {
    const tl = gsap.timeline();
    tl.to(this.mood, { power: 0.35, duration: 0.08, repeat: 3, yoyo: true, ease: "none" })
      .to(this.mood, { power: 1, duration: 0.6, ease: "expo.out" })
      .from(this.root.rotation, { x: 0.35, duration: 1.2, ease: "expo.out" }, 0)
      .from(this.root.position, { y: "-=0.4", duration: 1.2, ease: "expo.out" }, 0);
    return tl;
  }

  setHappy(on: boolean) {
    gsap.to(this.mood, { happy: on ? 1 : 0, duration: 0.35, ease: "power3.out", overwrite: true });
  }

  private scheduleBlink() {
    const wait = 2200 + Math.random() * 3200;
    window.setTimeout(() => {
      if (!this.reduced) {
        const double = Math.random() < 0.25;
        gsap.to(this.mood, { blink: 0.08, duration: 0.07, yoyo: true, repeat: double ? 3 : 1, ease: "power2.in" });
      }
      this.scheduleBlink();
    }, wait);
  }

  private maybeSpin(e: PointerEvent) {
    if (this.spinning || this.reduced) return;
    const r = this.canvas.getBoundingClientRect();
    if (e.clientY < r.top || e.clientY > r.bottom) return;
    const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(ndc, this.camera);
    if (!this.ray.intersectObjects(this.hitTargets, false).length) return;
    this.spinning = true;
    this.setHappy(true);
    gsap
      .timeline({ onComplete: () => ((this.spinning = false), this.setHappy(false)) })
      .to(this.head.rotation, { y: `+=${Math.PI * 2}`, duration: 1.1, ease: "back.inOut(1.4)" })
      .to(this.head.position, { y: "+=0.25", duration: 0.45, yoyo: true, repeat: 1, ease: "power2.out" }, 0);
  }

  start() {
    if (this.raf || !this.visible || document.hidden) return;
    this.last = performance.now();
    const loop = () => {
      if (!this.visible || document.hidden) {
        this.raf = 0;
        return;
      }
      this.raf = requestAnimationFrame(loop);
      this.frame();
    };
    this.raf = requestAnimationFrame(loop);
  }

  /** Render one frame immediately (used for reduced motion and first paint). */
  frame() {
    const now = performance.now();
    const dt = Math.min((now - (this.last || now)) / 1000, 0.05);
    this.last = now;
    this.time += dt;
    const t = this.time;
    const m = this.mood;
    const k = 1 - Math.pow(0.0015, dt); // frame-rate independent easing
    this.look.x += (this.pointer.x - this.look.x) * k;
    this.look.y += (this.pointer.y - this.look.y) * k;

    const down = this.scroll * 0.55;
    if (!this.spinning) this.head.rotation.y = this.look.x * 0.55;
    this.head.rotation.x = -this.look.y * 0.3 + down;
    this.head.rotation.z = -this.look.x * 0.06;
    this.body.rotation.y = this.look.x * 0.18;
    if (!this.reduced) {
      this.head.position.y = 0.35 + Math.sin(t * 1.6) * 0.035;
      this.antennaTip.scale.setScalar(1 + Math.sin(t * (4 + m.happy * 6)) * 0.12);
    }

    // eyes: follow the cursor inside the visor, blink, squint into a smile when happy
    this.eyes.position.x = this.look.x * 0.13;
    this.eyes.position.y = this.look.y * 0.07;
    const squash = m.blink * (1 - m.happy * 0.62);
    this.eyeL.scale.set(1, squash, 1);
    this.eyeR.scale.set(1, squash, 1);
    this.eyeL.position.y = this.eyeR.position.y = 0.04 + m.happy * 0.05;
    this.mouth.scale.setScalar(0.001 + m.happy);

    const glow = 0.15 + 0.85 * m.power;
    this.eyeMat.color.copy(ACCENT).multiplyScalar(glow * 1.15);

    this.root.position.z = -this.scroll * 1.2;
    this.renderer.render(this.scene, this.camera);
  }
}
