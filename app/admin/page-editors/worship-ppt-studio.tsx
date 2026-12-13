"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { ApiError, onchurchWorshipPpt, type Deck, type DeckElement, type DeckSlide, type DeckText } from "@/lib/api-client";

// 만든 예배 PPT 를 웹에서 PowerPoint 처럼 보고 고친다. 슬라이드 데이터는 서버가 .pptx 로 옮기는 것과 같아서
// 여기서 보이는 모습이 PowerPoint 에서 열린 모습과 같다. 저장하면 서버가 .pptx 를 다시 만든다.

const SLIDE_W = 13.33;
const SLIDE_H = 7.5;
const PT = 72;
const SNAP = 0.08;
const HISTORY_LIMIT = 100;

const FONTS: { name: string; css: string }[] = [
  { name: "맑은 고딕", css: "'Malgun Gothic','맑은 고딕','Apple SD Gothic Neo',var(--font-pretendard),sans-serif" },
  { name: "바탕", css: "Batang,'바탕',AppleMyungjo,'Noto Serif KR',serif" },
  { name: "나눔고딕", css: "NanumGothic,'나눔고딕','Nanum Gothic','Apple SD Gothic Neo',sans-serif" },
  { name: "나눔명조", css: "NanumMyeongjo,'나눔명조','Nanum Myeongjo',AppleMyungjo,serif" },
  { name: "굴림", css: "Gulim,'굴림','Apple SD Gothic Neo',sans-serif" },
  { name: "돋움", css: "Dotum,'돋움','Apple SD Gothic Neo',sans-serif" },
  { name: "궁서", css: "Gungsuh,'궁서',AppleMyungjo,serif" },
];
const fontCss = (name: string) => FONTS.find((f) => f.name === name)?.css ?? FONTS[0].css;

type Handle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";
const HANDLES: Handle[] = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];

type Props = {
  jobId: number;
  index: number;
  onClose: () => void;
  // 저장해서 슬라이드 수가 바뀌면 목록을 다시 받는다.
  onSaved: () => void;
};

/* ───────────── 슬라이드 그리기 ───────────── */

function textStyle(e: DeckText, scale: number): CSSProperties {
  return {
    fontFamily: fontCss(e.font),
    fontSize: (e.size / PT) * scale,
    lineHeight: e.line ? `${(e.line / PT) * scale}px` : 1.2,
    color: `#${e.color}`,
    fontWeight: e.bold ? 700 : 400,
    fontStyle: e.italic ? "italic" : undefined,
    textDecoration: e.underline ? "underline" : undefined,
    textAlign: e.align,
    justifyContent: e.valign === "top" ? "flex-start" : e.valign === "middle" ? "center" : "flex-end",
  };
}

function boxStyle(e: DeckElement, scale: number): CSSProperties {
  return { left: e.x * scale, top: e.y * scale, width: e.w * scale, height: e.h * scale };
}

function Paras({ e, scale }: { e: DeckText; scale: number }) {
  return e.paras.map((p, i) => (
    <div key={i} style={{ fontWeight: (p.bold ?? e.bold) ? 700 : 400, marginBottom: p.after ? (p.after / PT) * scale : undefined }}>
      {p.text || " "}
    </div>
  ));
}

function ElementView({ e, scale, images }: { e: DeckElement; scale: number; images: Record<string, string> }) {
  if (e.type === "image") {
    const url = images[e.src];
    // 서버가 준 잠깐 쓰는 주소라 next/image 로 최적화할 수 없다.
    // eslint-disable-next-line @next/next/no-img-element
    return url ? <img className="wps-img" src={url} alt="" draggable={false} /> : <div className="wps-img-missing">그림</div>;
  }
  if (e.type !== "text") {
    return (
      <div
        className="wps-shape"
        style={{
          background: e.fill ? `#${e.fill}` : "transparent",
          boxShadow: e.line ? `inset 0 0 0 ${Math.max(1, ((e.lineWidth ?? 1) / PT) * scale)}px #${e.line}` : undefined,
          borderRadius: e.type === "roundRect" ? (e.radius ?? 0.12) * scale : 0,
        }}
      />
    );
  }
  return (
    <div className="wps-text" style={textStyle(e, scale)}>
      <Paras e={e} scale={scale} />
    </div>
  );
}

/** 슬라이드 한 장(읽기 전용). 목록 미리보기와 발표 화면에 쓴다. */
function SlideView({ slide, scale, images }: { slide: DeckSlide; scale: number; images: Record<string, string> }) {
  return (
    <div className="wps-slide" style={{ width: SLIDE_W * scale, height: SLIDE_H * scale, background: `#${slide.bg}` }}>
      {slide.elements.map((e, i) => (
        <div key={i} className="wps-el" style={boxStyle(e, scale)}>
          <ElementView e={e} scale={scale} images={images} />
        </div>
      ))}
    </div>
  );
}

/* ───────────── 도움 함수 ───────────── */

const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const round = (n: number) => Math.round(n * 1000) / 1000;

// 배경이 어두우면 흰 글씨, 밝으면 검은 글씨
function contrastColor(bg: string): string {
  const n = parseInt(bg, 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? "1A202C" : "FFFFFF";
}

// 글 상자에서 고친 글을 문단으로 나눈다. 원래 문단의 굵기·간격은 같은 순서의 문단에 남긴다.
function readParas(el: HTMLElement, before: DeckText["paras"]): DeckText["paras"] {
  const lines = el.innerText.replace(/\n$/, "").split("\n");
  return lines.map((text, i) => {
    const old = before[Math.min(i, before.length - 1)];
    const para: DeckText["paras"][number] = { text };
    if (old?.bold !== undefined) para.bold = old.bold;
    if (i < before.length && before[i].after) para.after = before[i].after;
    return para;
  });
}

function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return !!el && (el.isContentEditable || ["INPUT", "SELECT", "TEXTAREA"].includes(el.tagName));
}

/* ───────────── 편집기 ───────────── */

type Drag = {
  mode: "move" | Handle;
  startX: number;
  startY: number;
  orig: { x: number; y: number; w: number; h: number };
  before: Deck;
  moved: boolean;
  ratio: number | null;
};

export function WorshipPptStudio({ jobId, index, onClose, onSaved }: Props) {
  const [name, setName] = useState("");
  const [deck, setDeck] = useState<Deck | null>(null);
  const [images, setImages] = useState<Record<string, string>>({});
  const [loadError, setLoadError] = useState("");
  const [current, setCurrent] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [past, setPast] = useState<Deck[]>([]);
  const [future, setFuture] = useState<Deck[]>([]);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [presenting, setPresenting] = useState<number | null>(null);
  const [guides, setGuides] = useState<{ x: boolean; y: boolean }>({ x: false, y: false });
  const [scale, setScale] = useState(60);
  const stageRef = useRef<HTMLDivElement>(null);
  const ready = deck !== null;
  const editRef = useRef<HTMLDivElement>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const drag = useRef<Drag | null>(null);
  const clipboard = useRef<DeckElement | null>(null);
  const dragSlide = useRef<number | null>(null);
  const deckRef = useRef<Deck | null>(null);
  useEffect(() => {
    deckRef.current = deck;
  }, [deck]);

  useEffect(() => {
    let cancelled = false;
    onchurchWorshipPpt.getDeck(jobId, index)
      .then((result) => {
        if (cancelled) return;
        setName(result.name);
        setDeck(result.deck);
        setImages(result.images);
      })
      .catch((e) => { if (!cancelled) setLoadError(e instanceof ApiError ? e.message : "PPT를 열지 못했어요. 잠시 후 다시 시도해 주세요."); });
    return () => { cancelled = true; };
  }, [jobId, index]);

  // 편집 화면이 떠 있는 동안 뒤 페이지가 스크롤되지 않게 한다.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, []);

  // 저장하지 않고 창을 닫으려 하면 묻는다.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  // 화면 크기에 맞춰 슬라이드를 키운다.
  useLayoutEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const fit = () => {
      const { width, height } = stage.getBoundingClientRect();
      setScale(Math.max(20, Math.min((width - 48) / SLIDE_W, (height - 48) / SLIDE_H)));
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(stage);
    return () => observer.disconnect();
  }, [ready]);

  /** 고치기 전 상태를 되돌리기 목록에 넣고 바꾼다. */
  const commit = useCallback((change: (draft: Deck) => void) => {
    const before = deckRef.current;
    if (!before) return;
    const next = clone(before);
    change(next);
    setPast((p) => [...p.slice(-HISTORY_LIMIT + 1), before]);
    setFuture([]);
    // 같은 이벤트 안에서 이어서 고칠 때(글 상자 편집 끝내기 → 저장 등) 바로 새 상태를 보도록 먼저 바꿔 둔다.
    deckRef.current = next;
    setDeck(next);
    setDirty(true);
  }, []);

  const slide = deck?.slides[Math.min(current, (deck?.slides.length ?? 1) - 1)];
  const element = slide && selected !== null ? slide.elements[selected] : undefined;

  function updateElement(change: (e: DeckElement) => void) {
    if (selected === null) return;
    commit((d) => change(d.slides[current].elements[selected]));
  }
  function updateText(change: (e: DeckText) => void) {
    updateElement((e) => { if (e.type === "text") change(e); });
  }

  function selectSlide(i: number) {
    finishEditing();
    setCurrent(i);
    setSelected(null);
  }

  function undo() {
    finishEditing();
    if (past.length === 0 || !deck) return;
    setFuture((f) => [deck, ...f]);
    setDeck(past[past.length - 1]);
    setPast((p) => p.slice(0, -1));
    setSelected(null);
    setDirty(true);
  }
  function redo() {
    finishEditing();
    if (future.length === 0 || !deck) return;
    setPast((p) => [...p, deck]);
    setDeck(future[0]);
    setFuture((f) => f.slice(1));
    setSelected(null);
    setDirty(true);
  }

  /* ── 글 상자 편집 ── */

  function finishEditing() {
    if (editing === null || !editRef.current || !deckRef.current) {
      setEditing(null);
      return;
    }
    const target = deckRef.current.slides[current]?.elements[editing];
    if (target?.type === "text") {
      const paras = readParas(editRef.current, target.paras);
      if (JSON.stringify(paras) !== JSON.stringify(target.paras)) {
        const at = editing;
        commit((d) => {
          const e = d.slides[current].elements[at];
          if (e.type === "text") e.paras = paras;
        });
      }
    }
    setEditing(null);
  }

  // 편집을 시작하면 글 상자에 글을 채우고 커서를 끝에 둔다.
  useEffect(() => {
    const el = editRef.current;
    if (editing === null || !el) return;
    el.focus();
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(false);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
  }, [editing]);

  /* ── 끌기·크기 바꾸기 ── */

  function onElementPointerDown(e: ReactPointerEvent, i: number, mode: Drag["mode"]) {
    if (!deck || !slide || editing === i) return;
    e.stopPropagation();
    e.preventDefault();
    if (editing !== null) finishEditing();
    setSelected(i);
    const el = slide.elements[i];
    drag.current = {
      mode,
      startX: e.clientX,
      startY: e.clientY,
      orig: { x: el.x, y: el.y, w: el.w, h: el.h },
      before: deck,
      moved: false,
      ratio: el.type === "image" ? el.w / el.h : null,
    };
  }

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const d = drag.current;
      if (!d || selected === null) return;
      const dx = (e.clientX - d.startX) / scale;
      const dy = (e.clientY - d.startY) / scale;
      if (!d.moved && Math.abs(dx) * scale < 3 && Math.abs(dy) * scale < 3) return;
      if (!d.moved) {
        d.moved = true;
        setPast((p) => [...p.slice(-HISTORY_LIMIT + 1), d.before]);
        setFuture([]);
        setDirty(true);
      }
      let { x, y, w, h } = d.orig;
      const snap = { x: false, y: false };
      if (d.mode === "move") {
        x += dx;
        y += dy;
        // 슬라이드 가운데에 가까우면 맞춘다.
        if (!e.altKey) {
          if (Math.abs(x + w / 2 - SLIDE_W / 2) < SNAP) { x = SLIDE_W / 2 - w / 2; snap.x = true; }
          if (Math.abs(y + h / 2 - SLIDE_H / 2) < SNAP) { y = SLIDE_H / 2 - h / 2; snap.y = true; }
        }
      } else {
        const m = d.mode;
        if (m.includes("e")) w = Math.max(0.1, d.orig.w + dx);
        if (m.includes("s")) h = Math.max(0.1, d.orig.h + dy);
        if (m.includes("w")) { w = Math.max(0.1, d.orig.w - dx); x = d.orig.x + d.orig.w - w; }
        if (m.includes("n")) { h = Math.max(0.1, d.orig.h - dy); y = d.orig.y + d.orig.h - h; }
        // 그림은 모서리로 늘릴 때 비율을 지킨다(Shift 를 누르면 자유롭게).
        const corner = m.length === 2;
        if (corner && d.ratio && !e.shiftKey) {
          h = w / d.ratio;
          if (m.includes("n")) y = d.orig.y + d.orig.h - h;
        } else if (corner && !d.ratio && e.shiftKey) {
          const r = d.orig.w / d.orig.h;
          h = w / r;
          if (m.includes("n")) y = d.orig.y + d.orig.h - h;
        }
      }
      setGuides(snap);
      setDeck((prev) => {
        if (!prev) return prev;
        const next = { ...prev, slides: prev.slides.slice() };
        const s = { ...next.slides[current], elements: next.slides[current].elements.slice() };
        s.elements[selected] = { ...s.elements[selected], x: round(x), y: round(y), w: round(w), h: round(h) };
        next.slides[current] = s;
        return next;
      });
    };
    const onUp = () => {
      drag.current = null;
      setGuides({ x: false, y: false });
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, [scale, selected, current]);

  /* ── 슬라이드·요소 추가 ── */

  function addSlide() {
    if (!slide) return;
    finishEditing();
    // 지금 슬라이드의 배경과 장식 도형을 그대로 쓴다.
    const decor = slide.elements.filter((e) => e.type === "rect");
    const color = contrastColor(slide.bg);
    commit((d) => {
      d.slides.splice(current + 1, 0, {
        bg: slide.bg,
        elements: [
          ...clone(decor),
          { type: "text", x: 0.8, y: 0.5, w: SLIDE_W - 1.6, h: 0.9, paras: [{ text: "제목" }], size: 36, color, font: "맑은 고딕", bold: true, align: "center", valign: "middle" },
          { type: "text", x: 0.8, y: 1.6, w: SLIDE_W - 1.6, h: 5.2, paras: [{ text: "내용을 입력하세요" }], size: 32, color, font: "맑은 고딕", align: "center", valign: "middle", line: 52 },
        ],
      });
    });
    setCurrent(current + 1);
    setSelected(null);
  }

  function duplicateSlide() {
    if (!slide) return;
    finishEditing();
    commit((d) => { d.slides.splice(current + 1, 0, clone(d.slides[current])); });
    setCurrent(current + 1);
    setSelected(null);
  }

  function deleteSlide() {
    if (!deck || deck.slides.length <= 1) return;
    finishEditing();
    commit((d) => { d.slides.splice(current, 1); });
    setCurrent(Math.max(0, Math.min(current, deck.slides.length - 2)));
    setSelected(null);
  }

  function moveSlide(from: number, to: number) {
    if (!deck || from === to || to < 0 || to >= deck.slides.length) return;
    finishEditing();
    commit((d) => {
      const [s] = d.slides.splice(from, 1);
      d.slides.splice(to, 0, s);
    });
    setCurrent(to);
    setSelected(null);
  }

  function addElement(e: DeckElement, edit = false) {
    if (!deck) return;
    finishEditing();
    const at = deck.slides[current].elements.length;
    commit((d) => { d.slides[current].elements.push(e); });
    setSelected(at);
    if (edit) setEditing(at);
  }

  function addTextBox() {
    if (!slide) return;
    addElement(
      { type: "text", x: 2, y: 3, w: SLIDE_W - 4, h: 1.2, paras: [{ text: "텍스트를 입력하세요" }], size: 32, color: contrastColor(slide.bg), font: "맑은 고딕", align: "center", valign: "middle" },
      true,
    );
  }

  function addShape() {
    if (!slide) return;
    addElement({ type: "roundRect", x: SLIDE_W / 2 - 2, y: SLIDE_H / 2 - 1, w: 4, h: 2, fill: "3B82C4", radius: 0.12 });
  }

  async function onImageFile(file: File | undefined) {
    if (!file) return;
    setMessage({ text: "그림을 올리는 중…" });
    try {
      const { key, url, ratio } = await onchurchWorshipPpt.uploadImage(jobId, index, file);
      setImages((m) => ({ ...m, [key]: url }));
      let w = 6;
      let h = w / ratio;
      if (h > 5) { h = 5; w = h * ratio; }
      addElement({ type: "image", src: key, x: round((SLIDE_W - w) / 2), y: round((SLIDE_H - h) / 2), w: round(w), h: round(h) });
      setMessage(null);
    } catch (e) {
      setMessage({ text: e instanceof ApiError ? e.message : "그림을 올리지 못했어요.", error: true });
    }
  }

  function deleteElement() {
    if (selected === null) return;
    const at = selected;
    commit((d) => { d.slides[current].elements.splice(at, 1); });
    setSelected(null);
    setEditing(null);
  }

  function reorderElement(dir: "front" | "back") {
    if (selected === null || !slide) return;
    const at = selected;
    const to = dir === "front" ? slide.elements.length - 1 : 0;
    if (at === to) return;
    commit((d) => {
      const els = d.slides[current].elements;
      const [e] = els.splice(at, 1);
      els.splice(to, 0, e);
    });
    setSelected(to);
  }

  function pasteElement() {
    if (!clipboard.current) return;
    const e = clone(clipboard.current);
    e.x = round(e.x + 0.2);
    e.y = round(e.y + 0.2);
    clipboard.current = e;
    addElement(clone(e));
  }

  /* ── 저장·받기 ── */

  // 진행 중인 저장. 저장 중에 닫기를 누르면 끝날 때까지 기다렸다 닫는다.
  const saving$ = useRef<Promise<boolean> | null>(null);

  function save(): Promise<boolean> {
    if (saving$.current) return saving$.current;
    const run = doSave().finally(() => { saving$.current = null; });
    saving$.current = run;
    return run;
  }

  async function doSave(): Promise<boolean> {
    finishEditing();
    // finishEditing 의 변경이 반영된 뒤 저장한다.
    await new Promise((r) => setTimeout(r, 0));
    const current = deckRef.current;
    if (!current) return false;
    setSaving(true);
    setMessage({ text: "저장하는 중…" });
    try {
      await onchurchWorshipPpt.saveDeck(jobId, index, current);
      // 저장하는 동안 더 고친 게 없으면 '저장됨'으로 바꾼다.
      if (deckRef.current === current || JSON.stringify(deckRef.current) === JSON.stringify(current)) setDirty(false);
      setMessage({ text: "저장했어요." });
      onSaved();
      return true;
    } catch (e) {
      setMessage({ text: e instanceof ApiError ? e.message : "저장하지 못했어요. 잠시 후 다시 시도해 주세요.", error: true });
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function download() {
    if (dirty && !(await save())) return;
    setMessage({ text: "PPT 파일을 준비하는 중…" });
    try {
      const { url } = await onchurchWorshipPpt.downloadUrl(jobId, index);
      setMessage(null);
      const link = document.createElement("a");
      link.href = url;
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (e) {
      setMessage({ text: e instanceof ApiError ? e.message : "내려받지 못했어요.", error: true });
    }
  }

  async function close() {
    finishEditing();
    if (saving$.current) {
      setMessage({ text: "저장이 끝나면 닫을게요…" });
      if (await saving$.current) {
        onClose();
        return;
      }
    }
    if (dirty && !window.confirm("저장하지 않은 변경 내용이 있어요. 저장하지 않고 닫을까요?")) return;
    onClose();
  }

  /* ── 단축키 ── */

  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {});
  const onKey = (e: KeyboardEvent) => {
    if (presenting !== null || !deck) return;
    const mod = e.metaKey || e.ctrlKey;
    if (mod && e.key.toLowerCase() === "s") { e.preventDefault(); void save(); return; }
    if (editing !== null) {
      if (e.key === "Escape") { e.preventDefault(); finishEditing(); }
      return;
    }
    if (isTyping(e.target)) return;
    if (mod && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
    if (mod && e.key.toLowerCase() === "y") { e.preventDefault(); redo(); return; }
    if (mod && e.key.toLowerCase() === "c" && element) { clipboard.current = clone(element); return; }
    if (mod && e.key.toLowerCase() === "v" && clipboard.current) { e.preventDefault(); pasteElement(); return; }
    if (mod && e.key.toLowerCase() === "d") { e.preventDefault(); if (element) { clipboard.current = clone(element); pasteElement(); } else duplicateSlide(); return; }
    if (e.key === "F5") { e.preventDefault(); setPresenting(e.shiftKey ? current : 0); return; }
    if (element) {
      if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); deleteElement(); return; }
      if (e.key === "Escape") { setSelected(null); return; }
      if (e.key === "Enter" && element.type === "text") { e.preventDefault(); setEditing(selected); return; }
      const step = e.shiftKey ? 0.5 : 0.05;
      const move = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
      if (move) {
        e.preventDefault();
        updateElement((el) => { el.x = round(el.x + move[0]); el.y = round(el.y + move[1]); });
      }
      return;
    }
    if (e.key === "ArrowDown" || e.key === "ArrowRight" || e.key === "PageDown") { e.preventDefault(); selectSlide(Math.min(deck.slides.length - 1, current + 1)); }
    if (e.key === "ArrowUp" || e.key === "ArrowLeft" || e.key === "PageUp") { e.preventDefault(); selectSlide(Math.max(0, current - 1)); }
    if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); deleteSlide(); }
  };
  // 매번 새 상태를 보는 처리기로 바꿔 둔다.
  useEffect(() => {
    keyRef.current = onKey;
  });
  useEffect(() => {
    const handler = (e: KeyboardEvent) => keyRef.current(e);
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);

  /* ── 화면 ── */

  if (loadError || !deck || !slide) {
    return (
      <div className="wps" role="dialog" aria-modal="true" aria-label="PPT 편집">
        <div className="wps-top">
          <strong className="wps-name">PPT 편집</strong>
          <button type="button" className="btn btn-secondary" onClick={onClose}>닫기</button>
        </div>
        <div className="wps-loading" role={loadError ? "alert" : "status"}>{loadError || "PPT를 여는 중…"}</div>
      </div>
    );
  }

  const thumbScale = 168 / SLIDE_W;
  const text = element?.type === "text" ? element : null;
  const shape = element && (element.type === "rect" || element.type === "roundRect") ? element : null;

  return (
    <div className="wps" role="dialog" aria-modal="true" aria-label={`${name} 편집`} data-clarity-mask="true">
      <div className="wps-top">
        <strong className="wps-name" title={name}>{name}</strong>
        <span className="wps-state" aria-live="polite">{saving ? "저장 중…" : dirty ? "저장 안 됨" : "저장됨"}</span>
        <div className="wps-top-actions">
          <button type="button" className="wps-btn" onClick={undo} disabled={past.length === 0} title="실행 취소 (Ctrl+Z)">↶</button>
          <button type="button" className="wps-btn" onClick={redo} disabled={future.length === 0} title="다시 실행 (Ctrl+Shift+Z)">↷</button>
          <button type="button" className="btn btn-secondary" onClick={() => setPresenting(current)} title="현재 슬라이드부터 발표 (Shift+F5)">▶ 발표</button>
          <button type="button" className="btn btn-secondary" onClick={() => void download()} disabled={saving}>받기</button>
          <button type="button" className="btn btn-primary" onClick={() => void save()} disabled={saving}>{saving ? "저장 중…" : "저장"}</button>
          <button type="button" className="wps-btn" onClick={() => void close()} aria-label="닫기" title="닫기">✕</button>
        </div>
      </div>

      <div className="wps-ribbon" role="toolbar" aria-label="편집 도구">
        <div className="wps-group">
          <button type="button" className="wps-btn wps-btn-text" onClick={addSlide}>＋ 새 슬라이드</button>
          <button type="button" className="wps-btn wps-btn-text" onClick={duplicateSlide}>복제</button>
          <button type="button" className="wps-btn wps-btn-text" onClick={deleteSlide} disabled={deck.slides.length <= 1}>슬라이드 삭제</button>
          <label className="wps-color" title="배경색">
            배경
            <input type="color" value={`#${slide.bg}`} onChange={(e) => { const v = e.target.value.slice(1).toUpperCase(); commit((d) => { d.slides[current].bg = v; }); }} />
          </label>
        </div>
        <div className="wps-group">
          <button type="button" className="wps-btn wps-btn-text" onClick={addTextBox}>가 글 상자</button>
          <button type="button" className="wps-btn wps-btn-text" onClick={() => imageInput.current?.click()}>그림</button>
          <button type="button" className="wps-btn wps-btn-text" onClick={addShape}>도형</button>
          <input ref={imageInput} type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; void onImageFile(f); }} />
        </div>
        {text && (
          <div className="wps-group">
            <select value={text.font} onChange={(e) => { const v = e.target.value; updateText((t) => { t.font = v; }); }} aria-label="글꼴">
              {FONTS.map((f) => <option key={f.name} value={f.name}>{f.name}</option>)}
            </select>
            <button type="button" className="wps-btn" onClick={() => updateText((t) => { t.size = Math.max(6, t.size - 2); })} aria-label="글자 작게">A−</button>
            <input
              className="wps-size"
              type="number"
              min={6}
              max={200}
              value={text.size}
              aria-label="글자 크기"
              onChange={(e) => { const v = Number(e.target.value); if (v >= 6 && v <= 200) updateText((t) => { t.size = v; }); }}
            />
            <button type="button" className="wps-btn" onClick={() => updateText((t) => { t.size = Math.min(200, t.size + 2); })} aria-label="글자 크게">A+</button>
            <button
              type="button"
              className={`wps-btn${text.bold ? " is-on" : ""}`}
              onClick={() => updateText((t) => { t.bold = !t.bold || undefined; t.paras = t.paras.map((p) => ({ text: p.text, ...(p.after ? { after: p.after } : {}) })); })}
              aria-pressed={!!text.bold}
              aria-label="굵게"
            ><b>B</b></button>
            <button type="button" className={`wps-btn${text.italic ? " is-on" : ""}`} onClick={() => updateText((t) => { t.italic = !t.italic || undefined; })} aria-pressed={!!text.italic} aria-label="기울임"><i>I</i></button>
            <button type="button" className={`wps-btn${text.underline ? " is-on" : ""}`} onClick={() => updateText((t) => { t.underline = !t.underline || undefined; })} aria-pressed={!!text.underline} aria-label="밑줄"><u>U</u></button>
            <label className="wps-color" title="글자색">
              <span style={{ borderBottom: `3px solid #${text.color}` }}>가</span>
              <input type="color" value={`#${text.color}`} onChange={(e) => { const v = e.target.value.slice(1).toUpperCase(); updateText((t) => { t.color = v; }); }} />
            </label>
            {(["left", "center", "right"] as const).map((a) => (
              <button key={a} type="button" className={`wps-btn${text.align === a ? " is-on" : ""}`} onClick={() => updateText((t) => { t.align = a; })} aria-label={{ left: "왼쪽 정렬", center: "가운데 정렬", right: "오른쪽 정렬" }[a]}>
                <AlignIcon align={a} />
              </button>
            ))}
            <select value={text.valign} onChange={(e) => { const v = e.target.value as DeckText["valign"]; updateText((t) => { t.valign = v; }); }} aria-label="세로 맞춤">
              <option value="top">위</option>
              <option value="middle">가운데</option>
              <option value="bottom">아래</option>
            </select>
            <select
              value={text.line ? String(Math.round((text.line / text.size) * 10) / 10) : "auto"}
              onChange={(e) => { const v = e.target.value; updateText((t) => { t.line = v === "auto" ? undefined : Math.round(t.size * Number(v)); }); }}
              aria-label="줄 간격"
            >
              <option value="auto">줄 간격 1.0</option>
              {[1.2, 1.4, 1.5, 1.7, 2].map((v) => <option key={v} value={String(v)}>줄 간격 {v}</option>)}
              {text.line && ![1.2, 1.4, 1.5, 1.7, 2].includes(Math.round((text.line / text.size) * 10) / 10) && (
                <option value={String(Math.round((text.line / text.size) * 10) / 10)}>줄 간격 {Math.round((text.line / text.size) * 10) / 10}</option>
              )}
            </select>
          </div>
        )}
        {shape && (
          <div className="wps-group">
            <label className="wps-color" title="채우기">
              채우기
              <input type="color" value={`#${shape.fill ?? "FFFFFF"}`} onChange={(e) => { const v = e.target.value.slice(1).toUpperCase(); updateElement((s) => { if (s.type !== "text" && s.type !== "image") s.fill = v; }); }} />
            </label>
            <button type="button" className="wps-btn wps-btn-text" onClick={() => updateElement((s) => { if (s.type !== "text" && s.type !== "image") s.fill = undefined; })}>채우기 없음</button>
            <label className="wps-color" title="테두리">
              테두리
              <input type="color" value={`#${shape.line ?? "000000"}`} onChange={(e) => { const v = e.target.value.slice(1).toUpperCase(); updateElement((s) => { if (s.type !== "text" && s.type !== "image") { s.line = v; s.lineWidth ??= 1.5; } }); }} />
            </label>
            <button type="button" className="wps-btn wps-btn-text" onClick={() => updateElement((s) => { if (s.type !== "text" && s.type !== "image") { s.line = undefined; s.lineWidth = undefined; } })}>테두리 없음</button>
          </div>
        )}
        {element && (
          <div className="wps-group">
            <button type="button" className="wps-btn wps-btn-text" onClick={() => reorderElement("front")}>맨 앞으로</button>
            <button type="button" className="wps-btn wps-btn-text" onClick={() => reorderElement("back")}>맨 뒤로</button>
            <button type="button" className="wps-btn wps-btn-text wps-danger" onClick={deleteElement}>삭제</button>
          </div>
        )}
      </div>

      <div className="wps-body">
        <ol className="wps-thumbs" aria-label="슬라이드 목록">
          {deck.slides.map((s, i) => (
            <li
              key={i}
              className={i === current ? "is-current" : undefined}
              draggable
              onDragStart={() => { dragSlide.current = i; }}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => { e.preventDefault(); if (dragSlide.current !== null) moveSlide(dragSlide.current, i); dragSlide.current = null; }}
            >
              <span className="wps-thumb-no">{i + 1}</span>
              <button type="button" className="wps-thumb" onClick={() => selectSlide(i)} aria-label={`${i + 1}번 슬라이드`} aria-current={i === current}>
                <SlideView slide={s} scale={thumbScale} images={images} />
              </button>
            </li>
          ))}
          <li className="wps-thumb-add">
            <button type="button" onClick={() => { setCurrent(deck.slides.length - 1); addSlide(); }} aria-label="맨 끝에 새 슬라이드">＋</button>
          </li>
        </ol>

        <div className="wps-stage" ref={stageRef} onPointerDown={() => { finishEditing(); setSelected(null); }}>
          <div className="wps-slide wps-canvas" style={{ width: SLIDE_W * scale, height: SLIDE_H * scale, background: `#${slide.bg}` }}>
            {slide.elements.map((e, i) => {
              const isSelected = i === selected;
              const isEditing = i === editing && e.type === "text";
              return (
                <div
                  key={`${current}-${i}`}
                  className={`wps-el wps-el-edit${isSelected ? " is-selected" : ""}${isEditing ? " is-editing" : ""}`}
                  style={boxStyle(e, scale)}
                  onPointerDown={(ev) => onElementPointerDown(ev, i, "move")}
                  onDoubleClick={(ev) => { ev.stopPropagation(); if (e.type === "text") { setSelected(i); setEditing(i); } }}
                >
                  {isEditing ? (
                    <div
                      ref={editRef}
                      className="wps-text wps-text-editing"
                      style={textStyle(e, scale)}
                      contentEditable
                      suppressContentEditableWarning
                      spellCheck={false}
                      onPointerDown={(ev) => ev.stopPropagation()}
                      onBlur={finishEditing}
                      // 글을 치는 순간부터 저장할 내용이 있다고 보여 준다(글 상자를 떠날 때 데이터에 반영된다).
                      onInput={() => setDirty(true)}
                      onPaste={(ev) => {
                        // 다른 곳에서 복사한 서식은 빼고 글만 넣는다.
                        ev.preventDefault();
                        document.execCommand("insertText", false, ev.clipboardData.getData("text/plain"));
                      }}
                    >
                      <Paras e={e} scale={scale} />
                    </div>
                  ) : (
                    <ElementView e={e} scale={scale} images={images} />
                  )}
                  {isSelected && !isEditing && HANDLES.map((h) => (
                    <span key={h} className={`wps-handle wps-handle-${h}`} onPointerDown={(ev) => onElementPointerDown(ev, i, h)} />
                  ))}
                </div>
              );
            })}
            {guides.x && <span className="wps-guide wps-guide-x" />}
            {guides.y && <span className="wps-guide wps-guide-y" />}
          </div>
        </div>
      </div>

      <div className="wps-status">
        <span>슬라이드 {current + 1} / {deck.slides.length}</span>
        {message && <span className={message.error ? "wps-status-error" : undefined} role={message.error ? "alert" : "status"}>{message.text}</span>}
        <span className="wps-hint">두 번 클릭해 글 고치기 · 끌어서 옮기기 · Delete 삭제 · Ctrl+Z 되돌리기 · Ctrl+S 저장</span>
      </div>

      {presenting !== null && (
        <Presenter deck={deck} images={images} start={presenting} onExit={(at) => { setPresenting(null); selectSlide(at); }} />
      )}
    </div>
  );
}

function AlignIcon({ align }: { align: "left" | "center" | "right" }) {
  const rows = [14, 9, 14, 9];
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      {rows.map((w, i) => {
        const x = align === "left" ? 1 : align === "right" ? 15 - w : (16 - w) / 2;
        return <rect key={i} x={x} y={2 + i * 3.4} width={w} height={1.6} rx={0.8} fill="currentColor" />;
      })}
    </svg>
  );
}

/** 발표 화면. 화살표·스페이스·클릭으로 넘기고 Esc 로 끝낸다. */
function Presenter({ deck, images, start, onExit }: { deck: Deck; images: Record<string, string>; start: number; onExit: (at: number) => void }) {
  const [at, setAt] = useState(start);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const ref = useRef<HTMLDivElement>(null);
  const atRef = useRef(at);
  const onExitRef = useRef(onExit);
  const countRef = useRef(deck.slides.length);
  useEffect(() => {
    atRef.current = at;
    onExitRef.current = onExit;
    countRef.current = deck.slides.length;
  });

  // 처음 한 번만 전체 화면으로 띄운다. 전체 화면이 되며 창 크기가 바뀌어 편집기가 다시 그려져도
  // 이 효과가 다시 돌면 전체 화면이 풀리고 발표가 바로 끝나 버리므로, 바뀌는 값은 ref 로 읽는다.
  useEffect(() => {
    const onExit = (at: number) => onExitRef.current(at);
    const el = ref.current;
    el?.requestFullscreen?.().catch(() => {});
    const fit = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    fit();
    window.addEventListener("resize", fit);
    const exit = () => { if (!document.fullscreenElement) onExit(atRef.current); };
    document.addEventListener("fullscreenchange", exit);
    const key = (e: KeyboardEvent) => {
      if (["ArrowRight", "ArrowDown", "PageDown", " ", "Enter"].includes(e.key)) { e.preventDefault(); setAt((a) => Math.min(countRef.current - 1, a + 1)); }
      if (["ArrowLeft", "ArrowUp", "PageUp", "Backspace"].includes(e.key)) { e.preventDefault(); setAt((a) => Math.max(0, a - 1)); }
      if (e.key === "Home") setAt(0);
      if (e.key === "End") setAt(countRef.current - 1);
      if (e.key === "Escape") {
        e.preventDefault();
        if (document.fullscreenElement) void document.exitFullscreen();
        else onExit(atRef.current);
      }
    };
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("resize", fit);
      document.removeEventListener("fullscreenchange", exit);
      window.removeEventListener("keydown", key, true);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    };
  }, []);

  const scale = Math.min(size.w / SLIDE_W, size.h / SLIDE_H) || 1;
  const next = () => setAt((a) => Math.min(deck.slides.length - 1, a + 1));
  const prev = () => setAt((a) => Math.max(0, a - 1));
  // 휴대폰에는 Esc 가 없고 아이폰은 전체 화면도 안 돼서, 화면 오른쪽 위 ✕ 로 끝낸다.
  const end = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => onExit(at));
    else onExit(at);
  };
  const touchX = useRef<number | null>(null);
  return (
    <div
      ref={ref}
      className="wps-present"
      // 화면 왼쪽 3분의 1을 누르면 앞 장, 나머지는 다음 장
      onClick={(e) => (e.clientX < window.innerWidth / 3 ? prev() : next())}
      onContextMenu={(e) => { e.preventDefault(); prev(); }}
      onTouchStart={(e) => { touchX.current = e.touches[0]?.clientX ?? null; }}
      onTouchEnd={(e) => {
        const start = touchX.current;
        touchX.current = null;
        const dx = start == null ? 0 : (e.changedTouches[0]?.clientX ?? start) - start;
        if (Math.abs(dx) > 50) {
          e.preventDefault(); // 밀기는 누름으로 치지 않는다
          if (dx < 0) next();
          else prev();
        }
      }}
    >
      <SlideView slide={deck.slides[at]} scale={scale} images={images} />
      <button type="button" className="wps-present-close" onClick={(e) => { e.stopPropagation(); end(); }} aria-label="발표 끝내기">✕</button>
      <span className="wps-present-no">{at + 1} / {deck.slides.length}<span className="wps-present-esc"> · Esc 끝내기</span></span>
    </div>
  );
}
