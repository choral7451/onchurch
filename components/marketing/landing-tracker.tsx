"use client";

import { useEffect } from "react";
import {
  addLandingSecond,
  flushTrack,
  markSignupClick,
  setLandingLoadMs,
  startLanding,
  track,
  type TrackEvent,
} from "@/lib/landing-track";
import { SIGNUP_FORM_SIGNATURE } from "@/lib/signup-steps";

// 랜딩이 바뀌어도 고칠 필요가 없도록 섹션·제목·버튼을 화면에서 직접 읽는다.
// - 섹션: 다른 section 안에 들어 있지 않은 모든 <section>. 이름은 안의 첫 제목(h1~h4).
//   data-section 을 붙이면 제목을 바꿔도 같은 섹션으로 이어지고, data-section-label 로 이름을 따로 정할 수 있다.
// - 버전: 섹션 구성·제목·가입 버튼 문구, 가입 화면의 단계 구성이 바뀌면 자동으로 새 버전이 된다(랜딩+가입 한 묶음).

const IDLE_MS = 30_000; // 이만큼 아무 조작이 없으면 자리를 비운 것으로 보고 시간을 세지 않는다.

function textOf(el: Element | null): string {
  if (!el) return "";
  // <br> 이나 줄이 나뉜 요소 사이가 붙지 않도록 글자 조각을 띄어서 잇는다.
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const parts: string[] = [];
  while (walker.nextNode()) parts.push(walker.currentNode.nodeValue ?? "");
  return parts.join(" ").replace(/\s+/g, " ").trim().slice(0, 100);
}

function hash(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

function readSections() {
  const used = new Set<string>();
  return Array.from(document.querySelectorAll<HTMLElement>("section"))
    .filter((el) => !el.parentElement?.closest("section"))
    .map((el, i) => {
      const heading = textOf(el.querySelector("h1, h2, h3, h4"));
      const base = el.dataset.section || el.id || heading || `section-${i + 1}`;
      const key = used.has(base) ? `${base}-${i + 1}` : base;
      used.add(key);
      return { el, key, label: el.dataset.sectionLabel || heading || key, pos: i };
    });
}

function clickName(el: Element): TrackEvent["name"] {
  if (!(el instanceof HTMLAnchorElement)) return "click_other";
  if (/^(tel|mailto|sms):/.test(el.protocol) || /(^|\.)kakao\.com$/.test(el.hostname)) return "click_contact";
  if (el.hostname !== window.location.hostname) return "click_site";
  return el.pathname.startsWith("/signup") ? "click_signup" : "click_other";
}

export function LandingTracker() {
  useEffect(() => {
    const sections = readSections();
    const signupTexts = Array.from(document.querySelectorAll('a[href^="/signup"]'), textOf);
    const landingVersion = hash(JSON.stringify([sections.map((s) => [s.key, s.label]), signupTexts]));
    const version = hash(JSON.stringify([landingVersion, hash(SIGNUP_FORM_SIGNATURE)]));
    const started = startLanding({
      version,
      headline: textOf(document.querySelector("h1")) || version,
      sections: sections.map(({ key, label }) => ({ key, label })),
    });
    if (!started) return;

    const dwell = new Map<string, number>();
    const seen = new Set<string>();
    const sendSection = (s: (typeof sections)[number]) =>
      track({ name: "section_view", key: s.key, label: s.label, pos: s.pos, seconds: dwell.get(s.key) ?? 0 });

    // GA 의 section_view 와 같은 기준: 섹션 윗부분이 화면 아래 25% 선을 넘으면 본 것으로 센다.
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const s = sections.find((x) => x.el === entry.target);
          if (!s || !entry.isIntersecting || seen.has(s.key)) continue;
          seen.add(s.key);
          sendSection(s);
          observer.unobserve(s.el);
        }
      },
      { rootMargin: "0px 0px -25% 0px" },
    );
    sections.forEach((s) => observer.observe(s.el));

    const sendAll = () => {
      sections.filter((s) => seen.has(s.key)).forEach(sendSection);
      flushTrack();
    };

    let lastInput = Date.now();
    const onInput = () => {
      lastInput = Date.now();
    };
    const inputs = ["scroll", "pointerdown", "pointermove", "keydown", "touchstart"];
    inputs.forEach((t) => window.addEventListener(t, onInput, { passive: true }));

    const interval = setInterval(() => {
      if (document.visibilityState !== "visible" || Date.now() - lastInput > IDLE_MS) return;
      const middle = window.innerHeight / 2;
      const current = sections.find((s) => {
        const r = s.el.getBoundingClientRect();
        return r.top <= middle && r.bottom > middle;
      });
      if (current) dwell.set(current.key, (dwell.get(current.key) ?? 0) + 1);
      const seconds = addLandingSecond();
      // 나갈 때 전송이 막히는 브라우저가 있어 중간에도 보낸다. 10초는 '바로 나감'을 가르는 기준.
      if (seconds === 10 || seconds === 30 || seconds % 60 === 0) sendAll();
    }, 1000);

    // 다른 페이지를 거쳐 왔으면 화면이 뜬 시간이 랜딩의 것이 아니므로 처음 연 페이지일 때만 잰다.
    const loadTimer = setTimeout(() => {
      const nav = performance.getEntriesByType("navigation")[0];
      const paint = performance.getEntriesByName("first-contentful-paint")[0];
      if (nav && paint && new URL(nav.name).pathname === "/") setLandingLoadMs(paint.startTime);
    }, 500);

    const onClick = (e: MouseEvent) => {
      const el = e.target instanceof Element ? e.target.closest("a, button, summary") : null;
      if (!el) return;
      const section = sections.find((s) => s.el.contains(el));
      const place =
        section?.label ?? (el.closest("nav") ? "상단 메뉴" : el.closest("footer") ? "맨 아래" : "화면에 고정된 버튼");
      const label = textOf(el) || el.getAttribute("aria-label") || "이름 없는 버튼";
      const name = clickName(el);
      const key = `${section?.key ?? place}:${label}`;
      track({ name, key, label, section: place });
      if (name === "click_signup") markSignupClick({ key: `click:${key}`, label, section: place });
    };
    document.addEventListener("click", onClick, true);

    const onHide = () => {
      if (document.visibilityState === "hidden") sendAll();
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", sendAll);

    return () => {
      observer.disconnect();
      clearInterval(interval);
      clearTimeout(loadTimer);
      inputs.forEach((t) => window.removeEventListener(t, onInput));
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", sendAll);
      sendAll();
    };
  }, []);

  return null;
}
