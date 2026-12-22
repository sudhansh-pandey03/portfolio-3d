import * as THREE from "three";
import { toonRamp, outline } from "./bot";
import {
  siTypescript, siJavascript, siReact, siNextdotjs, siNodedotjs, siExpress, siPostgresql, siMongodb, siPrisma,
  siDrizzle, siTrpc, siTailwindcss, siDocker, siGit, siZod, siClerk, siVercel, siGithub, siRazorpay, siReactquery,
  siPostman, siTurborepo, siOpenrouter, siNvidia, siJsonwebtokens,
} from "simple-icons";

type Icon = { title: string; path?: string; hex?: string };

const ICONS: Icon[] = [
  siTypescript, siJavascript, siReact, siNextdotjs, siNodedotjs, siExpress, siPostgresql, siMongodb, siPrisma,
  siDrizzle, siTrpc, siTailwindcss, siDocker, siGit, siZod, siClerk, siVercel, siGithub, siRazorpay,
  { ...siReactquery, title: "TanStack Query" }, siPostman, siTurborepo, siOpenrouter, { ...siNvidia, title: "NVIDIA NIM" },
  { ...siJsonwebtokens, title: "JWT" },
  // no official mark in the icon set: shown as a word
  { title: "Pinecone" }, { title: "Inngest" }, { title: "RAG" }, { title: "E2B" },
];

const SHELL = "#fffaf0";
/** pastel ball colours, cycled: cartoon confetti */
const TINTS = ["#fffaf0", "#d9f7e3", "#fff1b8", "#ffe0ea", "#dceeff", "#ffe6d1"];

function luminance(hex: string) {
  const n = parseInt(hex, 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

/** A ball texture: the mark printed on the front (u = 0.25) and the back (u = 0.75). */
function ballTexture(icon: Icon, maxAniso: number, tint: string): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 256;
  const g = c.getContext("2d")!;
  g.fillStyle = tint || SHELL;
  g.fillRect(0, 0, 512, 256);
  const color = icon.hex && luminance(icon.hex) < 0.6 ? `#${icon.hex}` : "#16161a";
  for (const cx of [128, 384]) {
    if (icon.path) {
      const size = 104;
      g.save();
      g.translate(cx - size / 2, 128 - size / 2);
      g.scale(size / 24, size / 24);
      g.fillStyle = color;
      g.fill(new Path2D(icon.path));
      g.restore();
    } else {
      g.fillStyle = "#16161a";
      g.font = `600 ${icon.title.length > 5 ? 30 : 46}px "JetBrains Mono Variable", monospace`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(icon.title, cx, 130);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = maxAniso;
  return t;
}

type Ball = { mesh: THREE.Mesh; r: number; p: THREE.Vector3; v: THREE.Vector3; title: string };

/**
 * "My tech stack": a heap of logo balls that pull toward the centre, collide with each other, and scatter
 * from the cursor. A tiny hand-rolled solver (sphere vs sphere), no physics library.
 */
export class Stack {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  private balls: Ball[] = [];
  private canvas: HTMLCanvasElement;
  private tip: HTMLElement;
  private mouse = new THREE.Vector3(999, 999, 0);
  private mouseActive = false;
  private ray = new THREE.Raycaster();
  private plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  private ndc = new THREE.Vector2();
  private halfW = 6;
  private halfH = 3.5;
  private visible = false;
  private raf = 0;
  private released = false;
  private reduced: boolean;
  private tmp = new THREE.Vector3();
  private time = 0;

  constructor(canvas: HTMLCanvasElement, tip: HTMLElement, reduced: boolean) {
    this.canvas = canvas;
    this.tip = tip;
    this.reduced = reduced;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setClearColor(0x000000, 0);
    const key = new THREE.DirectionalLight("#ffffff", 1.9);
    key.position.set(3, 5, 6);
    this.scene.add(key, new THREE.AmbientLight("#ffffff", 1.0));
    const ramp = toonRamp();

    const geo = new THREE.SphereGeometry(1, 48, 32);
    const aniso = this.renderer.capabilities.getMaxAnisotropy();
    ICONS.forEach((icon, i) => {
      const mat = new THREE.MeshToonMaterial({ map: ballTexture(icon, aniso, TINTS[i % TINTS.length]), gradientMap: ramp });
      const mesh = outline(new THREE.Mesh(geo, mat), 0.06);
      const r = 0.78 + ((i * 37) % 10) / 34; // 0.78 .. 1.04, deterministic variety
      mesh.scale.setScalar(r);
      this.scene.add(mesh);
      this.balls.push({ mesh, r, p: new THREE.Vector3(), v: new THREE.Vector3(), title: icon.title });
    });

    this.resize();
    this.scatter(true);
    window.addEventListener("resize", () => this.resize());
    canvas.addEventListener("pointermove", (e) => this.onMove(e));
    canvas.addEventListener("pointerleave", () => {
      this.mouseActive = false;
      this.tip.classList.remove("is-on");
    });
    new IntersectionObserver(
      ([en]) => {
        this.visible = en.isIntersecting;
        if (this.visible && !this.released) this.release();
        if (this.visible) this.start();
      },
      { threshold: 0.15 },
    ).observe(canvas);

    if (reduced) {
      // settle the heap off-screen, then show one still frame
      this.released = true;
      for (const b of this.balls) b.p.y -= this.halfH * 2.2;
      for (let i = 0; i < 600; i++) this.step(1 / 60);
      this.render();
    }
  }

  private resize() {
    const r = this.canvas.getBoundingClientRect();
    const w = Math.max(1, r.width);
    const h = Math.max(1, r.height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.position.set(0, 0, 16);
    this.camera.updateProjectionMatrix();
    const halfTan = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    this.halfH = 16 * halfTan;
    this.halfW = this.halfH * this.camera.aspect;
    // fewer, smaller-feeling balls on narrow screens: scale the whole heap
    const s = Math.min(1, this.halfW / 6.2);
    for (const b of this.balls) b.mesh.scale.setScalar(b.r * Math.max(0.5, s));
    if (this.reduced) this.render();
  }

  /** Start the balls above the frame (hidden) so they fall in when the section arrives. */
  private scatter(above: boolean) {
    this.balls.forEach((b, i) => {
      b.p.set(
        (Math.random() * 2 - 1) * this.halfW * 0.8,
        above ? this.halfH + 2 + i * 0.35 : (Math.random() * 2 - 1) * this.halfH,
        (Math.random() * 2 - 1) * 0.6,
      );
      b.v.set(0, 0, 0);
      b.mesh.position.copy(b.p);
    });
  }

  private release() {
    this.released = true;
  }

  private onMove(e: PointerEvent) {
    const r = this.canvas.getBoundingClientRect();
    this.ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(this.ndc, this.camera);
    this.ray.ray.intersectPlane(this.plane, this.mouse);
    this.mouseActive = true;
    const hit = this.ray.intersectObjects(this.balls.map((b) => b.mesh), false)[0];
    if (hit) {
      const ball = this.balls.find((b) => b.mesh === hit.object)!;
      this.tip.textContent = ball.title;
      this.tip.style.transform = `translate(${e.clientX - r.left + 14}px, ${e.clientY - r.top + 14}px)`;
      this.tip.classList.add("is-on");
    } else this.tip.classList.remove("is-on");
  }

  private step(dt: number) {
    const balls = this.balls;
    const scaleK = balls[0].mesh.scale.x / balls[0].r;
    // pull toward a resting heap in the middle, plus damping
    for (const b of balls) {
      const pull = this.released ? 5.5 : 0;
      b.v.x += -b.p.x * pull * 0.14 * dt;
      b.v.y += -b.p.y * pull * dt;
      b.v.z += -b.p.z * 6 * dt;
      if (this.mouseActive && !this.reduced) {
        const d = this.tmp.subVectors(b.p, this.mouse);
        d.z = 0;
        const dist = d.length();
        const R = 2.2;
        if (dist < R && dist > 0.0001) b.v.addScaledVector(d.normalize(), (1 - dist / R) * 60 * dt);
      }
      b.v.multiplyScalar(Math.pow(0.12, dt));
      b.p.addScaledVector(b.v, dt);
    }
    // sphere-sphere collisions (a few relaxation passes)
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 0; i < balls.length; i++) {
        const a = balls[i];
        for (let j = i + 1; j < balls.length; j++) {
          const b = balls[j];
          const min = (a.r + b.r) * scaleK;
          const d = this.tmp.subVectors(b.p, a.p);
          const dist = d.length();
          if (dist >= min || dist < 1e-5) continue;
          d.multiplyScalar(1 / dist);
          const push = (min - dist) * 0.5;
          a.p.addScaledVector(d, -push);
          b.p.addScaledVector(d, push);
          const rel = (b.v.x - a.v.x) * d.x + (b.v.y - a.v.y) * d.y + (b.v.z - a.v.z) * d.z;
          if (rel < 0) {
            a.v.addScaledVector(d, rel * 0.5);
            b.v.addScaledVector(d, -rel * 0.5);
          }
        }
      }
    }
    // logos stay readable: each ball only leans into its motion and sways a little
    this.time += dt;
    balls.forEach((b, i) => {
      const lean = 0.12;
      b.mesh.rotation.x = Math.max(-0.6, Math.min(0.6, -b.v.y * lean)) + Math.sin(this.time * 0.7 + i) * 0.08;
      b.mesh.rotation.y = Math.max(-0.6, Math.min(0.6, b.v.x * lean)) + Math.sin(this.time * 0.5 + i * 1.7) * 0.25;
      b.mesh.position.copy(b.p);
    });
  }

  private render() {
    this.renderer.render(this.scene, this.camera);
  }

  private start() {
    if (this.raf || this.reduced) return;
    let last = performance.now();
    const loop = (now: number) => {
      if (!this.visible || document.hidden) {
        this.raf = 0;
        return;
      }
      this.raf = requestAnimationFrame(loop);
      const dt = Math.min((now - last) / 1000, 1 / 30);
      last = now;
      this.step(dt);
      this.render();
    };
    this.raf = requestAnimationFrame(loop);
  }
}
