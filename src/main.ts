import "@fontsource-variable/fredoka/wdth.css";
import "@fontsource-variable/instrument-sans/index.css";
import "@fontsource-variable/jetbrains-mono/index.css";
import "./style.css";

import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";
import Lenis from "lenis";
import { Bot } from "./bot";
import { Stack } from "./stack";

gsap.registerPlugin(ScrollTrigger, SplitText);

const root = document.documentElement;
const reduced = root.classList.contains("reduce");
const fine = root.classList.contains("fine");
const $ = <T extends Element = HTMLElement>(s: string) => document.querySelector(s) as T;
const $$ = <T extends Element = HTMLElement>(s: string) => Array.from(document.querySelectorAll(s)) as T[];

// ---------------------------------------------------------------- smooth scroll on GSAP's ticker
const lenis = reduced ? null : new Lenis({ autoRaf: false, lerp: 0.09 });
if (lenis) {
  lenis.on("scroll", ScrollTrigger.update);
  gsap.ticker.add((t) => lenis.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);
}
history.scrollRestoration = "manual";

$$<HTMLAnchorElement>("a[data-scroll]").forEach((a) =>
  a.addEventListener("click", (e) => {
    const id = a.getAttribute("href")!;
    const target = id === "#top" ? 0 : (document.querySelector(id) as HTMLElement);
    if (target === null) return;
    e.preventDefault();
    if (lenis) lenis.scrollTo(target, { duration: 1.4, easing: (t) => 1 - Math.pow(1 - t, 4) });
    else if (target === 0) window.scrollTo({ top: 0 });
    else target.scrollIntoView();
    history.replaceState(null, "", id === "#top" ? location.pathname : id);
  }),
);

// ---------------------------------------------------------------- 3D
function webgl() {
  try {
    return !!document.createElement("canvas").getContext("webgl2");
  } catch {
    return false;
  }
}
const hasGL = webgl();
if (!hasGL) root.classList.add("no-gl");

let bot: Bot | null = null;
if (hasGL) {
  try {
    bot = new Bot($<HTMLCanvasElement>("#bot"), reduced);
    bot.frame();
  } catch (err) {
    console.warn("Hero 3D unavailable", err);
    root.classList.add("no-gl");
  }
}

// The bot smiles at anything clickable.
if (bot) {
  const b = bot;
  document.addEventListener("pointerover", (e) => {
    if ((e.target as Element).closest("a, button")) b.setHappy(true);
  });
  document.addEventListener("pointerout", (e) => {
    const to = e.relatedTarget as Element | null;
    if ((e.target as Element).closest("a, button") && !to?.closest("a, button")) b.setHappy(false);
  });
}

// ---------------------------------------------------------------- intro
function intro() {
  const name = new SplitText(".hero__name [data-split]", { type: "chars", charsClass: "char" });
  const tl = gsap.timeline({
    onComplete: () => {
      name.revert();
      root.classList.add("is-ready");
    },
  });
  root.classList.remove("is-loading");
  if (reduced) {
    gsap.set(".loader", { autoAlpha: 0 });
    if (bot) {
      bot.mood.power = 1;
      bot.frame();
    }
    tl.from([".hero__name", "[data-intro]", ".sticker"], { autoAlpha: 0, duration: 0.4 });
    return;
  }
  const curve = $("svg.loader__curve path");
  tl.to(".loader__line", { scaleX: 1, duration: 0.7, ease: "power3.inOut" })
    .to(".loader__line, .loader__text", { y: -30, autoAlpha: 0, duration: 0.4, ease: "power3.in" })
    .to(".loader", { yPercent: -100, duration: 0.95, ease: "expo.inOut" }, "-=0.1")
    .fromTo(curve, { attr: { d: "M0 0 H100 V0 Q50 10 0 0 Z" } }, { attr: { d: "M0 0 H100 V0 Q50 100 0 0 Z" }, duration: 0.45, ease: "power2.in" }, "<")
    .to(curve, { attr: { d: "M0 0 H100 V0 Q50 0 0 0 Z" }, duration: 0.5, ease: "power2.out" }, ">")
    .from(name.chars, { yPercent: 120, rotate: 12, scale: 0.6, duration: 0.9, stagger: 0.04, ease: "back.out(1.8)" }, "-=0.35")
    .from("[data-intro]", { y: 16, autoAlpha: 0, duration: 0.9, stagger: 0.06, ease: "expo.out" }, "-=0.8")
    .from(".sticker", { scale: 0, rotate: -40, duration: 0.8, stagger: 0.1, ease: "back.out(2.2)" }, "-=0.7");
  if (bot) tl.add(bot.powerOn(), 0.9);
}

// ---------------------------------------------------------------- role word: a letter-by-letter flip
function roleRotator() {
  const el = $("#role-word");
  const words = ["Engineer", "Developer", "Agent builder"];
  let i = 0;
  if (reduced) return;
  window.setInterval(() => {
    i = (i + 1) % words.length;
    gsap
      .timeline()
      .to(el, { yPercent: -100, autoAlpha: 0, duration: 0.35, ease: "power3.in" })
      .add(() => void (el.textContent = words[i]))
      .fromTo(el, { yPercent: 100, autoAlpha: 0 }, { yPercent: 0, autoAlpha: 1, duration: 0.55, ease: "expo.out" });
  }, 2600);
}

// ---------------------------------------------------------------- scroll choreography
function scrollScenes() {
  // hero: name drifts up, the bot looks down at what's next
  gsap.to(".hero__center", {
    yPercent: -18,
    ease: "none",
    scrollTrigger: { trigger: ".hero", start: "top top", end: "bottom top", scrub: true },
  });
  ScrollTrigger.create({
    trigger: ".hero",
    start: "top top",
    end: "bottom top",
    onUpdate: (s) => {
      if (bot) bot.scroll = s.progress;
    },
  });

  // nav gets a backdrop once you leave the hero
  ScrollTrigger.create({ start: 80, onToggle: (s) => $(".nav").classList.toggle("is-solid", s.isActive) });

  // section labels and titles
  $$("[data-split-lines]").forEach((el) => {
    const split = new SplitText(el, { type: "lines", mask: "lines", linesClass: "line" });
    gsap.from(split.lines, {
      yPercent: 110,
      duration: 1.1,
      stagger: 0.08,
      ease: "expo.out",
      scrollTrigger: { trigger: el, start: "top 85%" },
    });
  });
  $$(".label").forEach((el) =>
    gsap.from(el, { autoAlpha: 0, x: -12, duration: 0.8, ease: "expo.out", scrollTrigger: { trigger: el, start: "top 90%" } }),
  );

  // about: words light up as you read
  $$("[data-words]").forEach((el) => {
    const split = new SplitText(el, { type: "words", wordsClass: "word" });
    gsap.fromTo(
      split.words,
      { opacity: 0.16 },
      { opacity: 1, stagger: 0.1, ease: "none", scrollTrigger: { trigger: el, start: "top 80%", end: "bottom 45%", scrub: true } },
    );
  });

  // numbers count up once
  $$<HTMLElement>("[data-count]").forEach((el) => {
    const to = Number(el.dataset.count);
    const dec = Number(el.dataset.decimals ?? 0);
    const obj = { v: 0 };
    ScrollTrigger.create({
      trigger: el,
      start: "top 88%",
      once: true,
      onEnter: () =>
        gsap.to(obj, { v: to, duration: 1.6, ease: "expo.out", onUpdate: () => void (el.textContent = obj.v.toFixed(dec)) }),
    });
  });

  // work: cards stack; the one underneath shrinks and dims as the next slides over it
  const cards = $$(".card");
  cards.forEach((card, i) => {
    const next = cards[i + 1];
    if (!next || window.innerWidth < 820) return;
    gsap.to(card, {
      scale: 0.92,
      filter: "brightness(0.55)",
      ease: "none",
      scrollTrigger: { trigger: next, start: "top bottom", end: "top 14%", scrub: true },
    });
  });

  // terminal lines type in when the Suddh0 card arrives
  const lines = $$("#term p");
  gsap.from(lines, {
    autoAlpha: 0,
    x: -8,
    duration: 0.4,
    stagger: 0.28,
    ease: "power2.out",
    scrollTrigger: { trigger: "#term", start: "top 80%" },
  });

  // name marquee: always drifting, faster and reversed with scroll velocity
  const track = $(".marquee__track");
  if (!reduced && track) {
    let x = 0;
    let dir = -1;
    let boost = 0;
    ScrollTrigger.create({
      onUpdate: (s) => {
        dir = s.direction === 1 ? -1 : 1;
        boost = Math.min(Math.abs(s.getVelocity()) / 220, 12);
      },
    });
    gsap.ticker.add((_t, dt) => {
      const half = track.scrollWidth / 2;
      boost *= 0.92;
      x += dir * (0.045 + boost * 0.02) * dt;
      if (x <= -half) x += half;
      if (x > 0) x -= half;
      gsap.set(track, { x });
    });
    gsap.fromTo(".marquee", { rotate: -4 }, { rotate: 2, ease: "none", scrollTrigger: { trigger: ".marquee", start: "top bottom", end: "bottom top", scrub: true } });
  }

  // contact badge keeps turning
  if (!reduced) gsap.to(".badge__ring", { rotate: 360, duration: 14, repeat: -1, ease: "none", transformOrigin: "50% 50%" });

  // path rows
  $$(".row").forEach((row) =>
    gsap.from(row, { y: 30, autoAlpha: 0, duration: 0.9, ease: "expo.out", scrollTrigger: { trigger: row, start: "top 90%" } }),
  );
}

// ---------------------------------------------------------------- magnetic buttons and the cursor
function magnetic() {
  if (!fine || reduced) return;
  $$("[data-magnetic]").forEach((el) => {
    const xTo = gsap.quickTo(el, "x", { duration: 0.6, ease: "elastic.out(1, 0.4)" });
    const yTo = gsap.quickTo(el, "y", { duration: 0.6, ease: "elastic.out(1, 0.4)" });
    el.addEventListener("pointermove", (e) => {
      const r = el.getBoundingClientRect();
      xTo((e.clientX - r.left - r.width / 2) * 0.3);
      yTo((e.clientY - r.top - r.height / 2) * 0.4);
    });
    el.addEventListener("pointerleave", () => (xTo(0), yTo(0)));
  });
}

function cursor() {
  if (!fine || reduced) return;
  const c = $(".cursor");
  const xTo = gsap.quickTo(c, "x", { duration: 0.25, ease: "power3.out" });
  const yTo = gsap.quickTo(c, "y", { duration: 0.25, ease: "power3.out" });
  window.addEventListener("pointermove", (e) => {
    root.classList.add("has-cursor");
    xTo(e.clientX);
    yTo(e.clientY);
    c.classList.toggle("is-link", !!(e.target as Element).closest("a, button"));
  });
  document.addEventListener("pointerleave", () => root.classList.remove("has-cursor"));
}

// work index: a preview window follows the cursor and slides to the hovered project
function preview() {
  if (!fine || reduced) return;
  const box = $(".preview");
  const strip = $(".preview__strip");
  const list = $(".index__list");
  if (!box || !list) return;
  gsap.set(box, { xPercent: -50, yPercent: -50, scale: 0 });
  const xTo = gsap.quickTo(box, "x", { duration: 0.7, ease: "power3.out" });
  const yTo = gsap.quickTo(box, "y", { duration: 0.7, ease: "power3.out" });
  const parent = box.offsetParent as HTMLElement;
  window.addEventListener("pointermove", (e) => {
    const r = parent.getBoundingClientRect();
    xTo(e.clientX - r.left);
    yTo(e.clientY - r.top);
  });
  $$<HTMLElement>(".index__row").forEach((row) =>
    row.addEventListener("pointerenter", () => {
      gsap.to(strip, { yPercent: -50 * Number(row.dataset.preview), duration: 0.6, ease: "expo.out" });
    }),
  );
  list.addEventListener("pointerenter", () => gsap.to(box, { scale: 1, rotate: -4, duration: 0.5, ease: "back.out(2)" }));
  list.addEventListener("pointerleave", () => gsap.to(box, { scale: 0, rotate: 0, duration: 0.35, ease: "power3.in" }));
}

function clock() {
  const el = $("#clock");
  const fmt = new Intl.DateTimeFormat("en-IN", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata", hour12: true });
  const tick = () => (el.textContent = fmt.format(new Date()));
  tick();
  window.setInterval(tick, 15000);
}

// ---------------------------------------------------------------- boot
async function boot() {
  await document.fonts.ready;
  intro();
  roleRotator();
  scrollScenes();
  magnetic();
  cursor();
  preview();
  clock();
  if (hasGL) {
    try {
      new Stack($<HTMLCanvasElement>("#balls"), $("#ball-tip"), reduced);
    } catch (err) {
      console.warn("Tech stack 3D unavailable", err);
      root.classList.add("no-gl");
    }
  }
  ScrollTrigger.refresh();
}
boot();
