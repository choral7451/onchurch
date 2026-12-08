"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { SLIDE_H, SLIDE_W } from "@/lib/worship-templates";
import { nextDeckId, type DeckElement, type DeckSlide, type DeckText, type WorshipDeck } from "@/lib/worship-pptx";

// 만든 슬라이드를 PPT 처럼 보며 고치는 화면. 왼쪽 슬라이드 목록, 가운데 큰 슬라이드에서 글자를 눌러 바로 고친다.
// 좌표는 PPT 와 같은 인치·pt 라 CSS 의 in·pt 단위로 그대로 그리고, 화면 폭에 맞게 줄인다.

const PX_PER_IN = 96;
const FONT_STACK: Record<string, string> = {
  "맑은 고딕": "'Malgun Gothic', 'Apple SD Gothic Neo', Pretendard, sans-serif",
  "바탕": "Batang, AppleMyungjo, 'Noto Serif KR', serif",
};
const MIN_SIZE = 10;
const MAX_SIZE = 96;

type Update = (update: (deck: WorshipDeck) => WorshipDeck) => void;

function boxStyle(el: DeckElement): CSSProperties {
  return { position: "absolute", left: `${el.x}in`, top: `${el.y}in`, width: `${el.w}in`, height: `${el.h}in` };
}

// 고친 글을 문단으로 나눈다. 줄 수가 바뀌어도 같은 자리 문단의 굵기·간격은 이어받는다.
function readParas(host: HTMLElement, before: DeckText["paras"]): DeckText["paras"] {
  const lines = host.innerText.replace(/\n$/, "").split("\n");
  return lines.map((text, i) => ({ ...(before[i] ?? before[before.length - 1] ?? {}), text }));
}

function TextBox({ el, editable, selected, onSelect, onCommit }: {
  el: DeckText;
  editable: boolean;
  selected: boolean;
  onSelect?: () => void;
  onCommit?: (paras: DeckText["paras"]) => void;
}) {
  return (
    <div
      className="wslide-text"
      data-selected={selected || undefined}
      style={{
        ...boxStyle(el),
        justifyContent: el.valign === "middle" ? "center" : "flex-start",
        textAlign: el.align,
        fontFamily: FONT_STACK[el.font] ?? el.font,
        fontSize: `${el.size}pt`,
        fontWeight: el.bold ? 700 : 400,
        lineHeight: el.line ? `${el.line}pt` : 1.2,
        color: `#${el.color}`,
      }}
    >
      <div
        className="wslide-text-body"
        contentEditable={editable || undefined}
        suppressContentEditableWarning
        spellCheck={false}
        role={editable ? "textbox" : undefined}
        aria-multiline={editable || undefined}
        aria-label={editable ? "슬라이드 글" : undefined}
        onFocus={onSelect}
        onMouseDown={(e) => { if (editable) e.stopPropagation(); }}
        onBlur={(e) => onCommit?.(readParas(e.currentTarget, el.paras))}
      >
        {el.paras.map((p, i) => (
          <div key={i} style={{ fontWeight: p.bold === undefined ? undefined : p.bold ? 700 : 400, marginBottom: p.after ? `${p.after}pt` : undefined }}>
            {p.text || <br />}
          </div>
        ))}
      </div>
    </div>
  );
}

function SlideView({ slide, editable = false, selectedId = null, revision = 0, onSelect, onCommit }: {
  slide: DeckSlide;
  editable?: boolean;
  selectedId?: number | null;
  revision?: number;
  onSelect?: (id: number | null) => void;
  onCommit?: (id: number, paras: DeckText["paras"]) => void;
}) {
  const frame = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);
  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setScale(entry.contentRect.width / (SLIDE_W * PX_PER_IN)));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={frame} className="wslide-frame" onMouseDown={editable ? () => onSelect?.(null) : undefined}>
      <div
        className="wslide-canvas"
        style={{ width: `${SLIDE_W}in`, height: `${SLIDE_H}in`, background: `#${slide.bg}`, transform: `scale(${scale})`, visibility: scale ? "visible" : "hidden" }}
      >
        {slide.elements.map((el) => {
          if (el.kind === "shape") {
            return (
              <div key={el.id} style={{
                ...boxStyle(el),
                background: el.fill ? `#${el.fill}` : undefined,
                border: el.line ? `${el.line.width}pt solid #${el.line.color}` : undefined,
                borderRadius: el.radius ? `${el.radius}in` : undefined,
                boxSizing: "border-box",
              }} />
            );
          }
          // eslint-disable-next-line @next/next/no-img-element
          if (el.kind === "image") return <img key={el.id} src={el.data} alt="" draggable={false} style={{ ...boxStyle(el), objectFit: "fill" }} />;
          return (
            <TextBox
              // 고친 내용을 저장하면 새로 그려 화면과 저장된 내용을 맞춘다.
              key={`${el.id}-${revision}`}
              el={el}
              editable={editable}
              selected={editable && selectedId === el.id}
              onSelect={() => onSelect?.(el.id)}
              onCommit={(paras) => onCommit?.(el.id, paras)}
            />
          );
        })}
      </div>
    </div>
  );
}

export function WorshipSlideEditor({ deck, onChange, onBack, newSlide, download }: {
  deck: WorshipDeck;
  onChange: Update;
  onBack: () => void;
  newSlide: () => DeckSlide;
  download: ReactNode;
}) {
  const [current, setCurrent] = useState(0);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [revision, setRevision] = useState(0);
  const thumbs = useRef<HTMLOListElement>(null);
  const index = Math.min(current, deck.slides.length - 1);
  const slide = deck.slides[index];
  const selected = slide.elements.find((el): el is DeckText => el.kind === "text" && el.id === selectedId) ?? null;

  useEffect(() => {
    // 목록 안에서만 움직인다(scrollIntoView 는 페이지 전체까지 굴린다).
    const list = thumbs.current;
    const item = list?.children[index] as HTMLElement | undefined;
    if (!list || !item) return;
    const vertical = list.scrollHeight > list.clientHeight;
    if (vertical) {
      if (item.offsetTop < list.scrollTop) list.scrollTop = item.offsetTop;
      else if (item.offsetTop + item.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = item.offsetTop + item.offsetHeight - list.clientHeight;
    } else {
      if (item.offsetLeft < list.scrollLeft) list.scrollLeft = item.offsetLeft;
      else if (item.offsetLeft + item.offsetWidth > list.scrollLeft + list.clientWidth) list.scrollLeft = item.offsetLeft + item.offsetWidth - list.clientWidth;
    }
  }, [index]);

  function go(next: number) {
    setCurrent(Math.max(0, Math.min(deck.slides.length - 1, next)));
    setSelectedId(null);
  }
  function updateSlides(update: (slides: DeckSlide[]) => DeckSlide[]) {
    onChange((d) => ({ ...d, slides: update(d.slides) }));
  }
  function updateText(id: number, patch: (el: DeckText) => DeckText) {
    updateSlides((slides) => slides.map((s, i) => (i !== index ? s : {
      ...s,
      elements: s.elements.map((el) => (el.kind === "text" && el.id === id ? patch(el) : el)),
    })));
  }
  function commit(id: number, paras: DeckText["paras"]) {
    const before = slide.elements.find((el) => el.id === id);
    if (before?.kind === "text" && JSON.stringify(before.paras) === JSON.stringify(paras)) return;
    updateText(id, (el) => ({ ...el, paras }));
    setRevision((r) => r + 1);
  }
  function move(delta: number) {
    const to = index + delta;
    if (to < 0 || to >= deck.slides.length) return;
    updateSlides((slides) => {
      const list = slides.slice();
      [list[index], list[to]] = [list[to], list[index]];
      return list;
    });
    setCurrent(to);
  }
  function duplicate() {
    const copy: DeckSlide = { ...slide, id: nextDeckId(), elements: slide.elements.map((el) => ({ ...el, id: nextDeckId() })) };
    updateSlides((slides) => [...slides.slice(0, index + 1), copy, ...slides.slice(index + 1)]);
    go(index + 1);
  }
  function remove() {
    if (deck.slides.length <= 1) return;
    updateSlides((slides) => slides.filter((_, i) => i !== index));
    setCurrent(Math.min(index, deck.slides.length - 2));
    setSelectedId(null);
  }
  function add() {
    const blank = newSlide();
    updateSlides((slides) => [...slides.slice(0, index + 1), blank, ...slides.slice(index + 1)]);
    go(index + 1);
  }
  function resize(delta: number) {
    if (!selected) return;
    updateText(selected.id, (el) => ({ ...el, size: Math.max(MIN_SIZE, Math.min(MAX_SIZE, el.size + delta)) }));
  }
  const allBold = selected ? selected.paras.every((p) => p.bold ?? selected.bold) : false;

  return (
    <section
      className="wslide"
      aria-label="슬라이드 편집"
      onKeyDown={(e) => {
        const target = e.target as HTMLElement;
        if (target.isContentEditable || target.tagName === "INPUT" || target.tagName === "TEXTAREA") return;
        if (e.key === "ArrowUp" || e.key === "ArrowLeft") { e.preventDefault(); go(index - 1); }
        if (e.key === "ArrowDown" || e.key === "ArrowRight") { e.preventDefault(); go(index + 1); }
      }}
    >
      <div className="wslide-bar">
        <button type="button" className="btn btn-secondary" onClick={onBack}>← 예배 순서</button>
        <div className="wslide-tools" role="group" aria-label="글자">
          <button type="button" disabled={!selected} onClick={() => resize(-2)} aria-label="글자 작게">가-</button>
          <span className="wslide-size" aria-live="polite">{selected ? `${selected.size}pt` : "글 선택"}</span>
          <button type="button" disabled={!selected} onClick={() => resize(2)} aria-label="글자 크게">가+</button>
          <button type="button" disabled={!selected} aria-pressed={allBold} onClick={() => selected && updateText(selected.id, (el) => ({ ...el, bold: !allBold, paras: el.paras.map((p) => ({ ...p, bold: undefined })) }))}><b>굵게</b></button>
          <button type="button" disabled={!selected} onClick={() => selected && updateText(selected.id, (el) => ({ ...el, align: el.align === "center" ? "left" : "center" }))}>
            {selected?.align === "center" ? "왼쪽 정렬" : "가운데 정렬"}
          </button>
        </div>
        <div className="wslide-tools" role="group" aria-label="슬라이드">
          <button type="button" disabled={index === 0} onClick={() => move(-1)} aria-label="슬라이드 앞으로">↑</button>
          <button type="button" disabled={index === deck.slides.length - 1} onClick={() => move(1)} aria-label="슬라이드 뒤로">↓</button>
          <button type="button" onClick={duplicate}>복제</button>
          <button type="button" disabled={deck.slides.length <= 1} onClick={remove}>삭제</button>
          <button type="button" onClick={add}>+ 새 슬라이드</button>
        </div>
      </div>
      <div className="wslide-body">
        <ol ref={thumbs} className="wslide-thumbs" aria-label="슬라이드 목록">
          {deck.slides.map((s, i) => (
            <li key={s.id}>
              <button type="button" aria-current={i === index || undefined} aria-label={`${i + 1}번 슬라이드 ${s.name}`} onClick={() => go(i)}>
                <span className="wslide-thumb-num">{i + 1}</span>
                <SlideView slide={s} />
              </button>
            </li>
          ))}
        </ol>
        <div className="wslide-stage">
          <SlideView
            slide={slide}
            editable
            selectedId={selectedId}
            revision={revision}
            onSelect={setSelectedId}
            onCommit={commit}
          />
          <p className="form-hint">{index + 1} / {deck.slides.length} · {slide.name} — 글자를 눌러 바로 고칠 수 있어요. 방향키로 슬라이드를 넘겨요.</p>
        </div>
      </div>
      <div className="worship-ppt-foot">{download}</div>
    </section>
  );
}
