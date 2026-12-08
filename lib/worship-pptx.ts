import { onchurchWorshipPpt, type WorshipOrderItem } from "@/lib/api-client";
import { BODY_TEXT, isCongregation, layoutText, type ContentBlock } from "@/lib/worship-materials";
import { BODY_FONT, SLIDE_H as H, SLIDE_W as W, type Decor, type WorshipTemplate } from "@/lib/worship-templates";

// 예배 순서 → PPT(.pptx). 서버를 거치지 않고 브라우저에서 만든다.

export type WorshipPptInput = {
  churchName: string;
  serviceName: string;
  // YYYY-MM-DD. 비어 있으면 표지에 날짜를 넣지 않는다.
  serviceDate: string;
  items: (WorshipOrderItem & { blocks: ContentBlock[] })[];
  template: WorshipTemplate;
  logoUrl: string | null;
};

const PT = 72; // 1인치 = 72pt
// 본문 영역(인치)
const BODY_Y = 1.4;
const BODY_H = BODY_TEXT.height / PT;

// 긴 글이 슬라이드 밖으로 나가지 않도록 글자 수에 맞춰 크기를 줄인다.
function fitSize(text: string, steps: [number, number][], min: number): number {
  return steps.find(([max]) => text.length <= max)?.[1] ?? min;
}

function dateLabel(ymd: string): string {
  const m = ymd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[1]}년 ${Number(m[2])}월 ${Number(m[3])}일` : "";
}

// 악보 이미지를 슬라이드에 맞는 크기의 JPG 로 바꾼다. 읽지 못하면 빠진 채로 만들지 않고 알려 준다.
async function imageData(file: File): Promise<{ data: string; ratio: number }> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error(`‘${file.name.normalize("NFC")}’ 이미지를 읽지 못했어요. 파일을 확인해 주세요.`);
  }
  const scale = Math.min(1, 1920 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d");
  if (ctx) {
    // 배경이 투명한 악보가 검게 나오지 않도록 흰색을 먼저 깐다.
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  }
  const ratio = bitmap.width / bitmap.height;
  bitmap.close();
  return { data: canvas.toDataURL("image/jpeg", 0.9), ratio };
}

// 로고를 PNG 로 바꿔 담는다(PPT 는 webp 를 못 여는 경우가 있다). 불러오지 못하면 로고 없이 만든다.
async function loadLogo(url: string): Promise<{ data: string; ratio: number } | null> {
  try {
    // 저장소(S3)를 바로 읽으면 CORS 로 막혀서 우리 도메인의 이미지 경로를 거친다(next.config.ts images).
    const res = await fetch(`/_next/image?url=${encodeURIComponent(url)}&w=640&q=75`);
    if (!res.ok) return null;
    const bitmap = await createImageBitmap(await res.blob());
    const scale = Math.min(1, 600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return { data: canvas.toDataURL("image/png"), ratio: bitmap.width / bitmap.height };
  } catch {
    return null;
  }
}

export function downloadFile(file: Blob, fileName: string): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // 바로 지우면 내려받기가 시작되지 않는 브라우저가 있다.
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

// 슬라이드 모델. 화면 편집기가 이 모델을 보여 주고 고치며, 내려받을 때 그대로 PPT 로 바꾼다. 좌표는 인치, 글자 크기·간격은 pt.
export type DeckPara = { text: string; bold?: boolean; after?: number };
export type DeckText = {
  kind: "text"; id: number; x: number; y: number; w: number; h: number;
  paras: DeckPara[]; size: number; color: string; font: string; bold?: boolean;
  align: "left" | "center"; valign: "top" | "middle";
  // 줄 높이(pt). 없으면 글꼴 기본값.
  line?: number;
};
export type DeckImage = { kind: "image"; id: number; x: number; y: number; w: number; h: number; data: string };
export type DeckShape = { kind: "shape"; id: number; x: number; y: number; w: number; h: number; fill?: string; line?: { color: string; width: number }; radius?: number };
export type DeckElement = DeckText | DeckImage | DeckShape;
export type DeckSlide = { id: number; name: string; bg: string; elements: DeckElement[] };
export type WorshipDeck = { title: string; fileName: string; slides: DeckSlide[] };

let lastId = 0;
export const nextDeckId = (): number => ++lastId;

type TextStyle = Omit<DeckText, "kind" | "id" | "paras" | "x" | "y" | "w" | "h">;
type Box = { x: number; y: number; w: number; h: number };

function textEl(content: string | DeckPara[], box: Box, style: TextStyle): DeckText {
  const paras = typeof content === "string" ? content.split("\n").map((text) => ({ text })) : content;
  return { kind: "text", id: nextDeckId(), ...box, paras, ...style };
}

function surface(name: string, style: { bg: string; decor: Decor[] }): DeckSlide {
  return {
    id: nextDeckId(),
    name,
    bg: style.bg,
    elements: style.decor.map((d): DeckShape => ({
      kind: "shape", id: nextDeckId(), x: d.x, y: d.y, w: d.w, h: d.h,
      ...("fill" in d ? { fill: d.fill } : { line: { color: d.line, width: d.width } }),
    })),
  };
}

/** 편집기에서 '새 슬라이드'로 넣는 빈 본문 슬라이드 */
export function blankWorshipSlide(template: WorshipTemplate): DeckSlide {
  const { page, titleFont } = template;
  const slide = surface("새 슬라이드", page);
  slide.elements.push(
    textEl("제목", { x: 0.8, y: 0.5, w: W - 1.6, h: 0.65 }, { align: "left", valign: "middle", font: titleFont, size: 24, bold: true, color: page.label }),
    textEl("내용을 입력하세요", { x: 0.8, y: BODY_Y, w: W - 1.6, h: BODY_H }, { align: "left", valign: "top", font: BODY_FONT, size: BODY_TEXT.size, line: 48, color: page.text }),
  );
  return slide;
}

export async function buildWorshipDeck(input: WorshipPptInput): Promise<WorshipDeck> {
  const logo = input.logoUrl ? await loadLogo(input.logoUrl) : null;
  const { cover: coverStyle, page: pageStyle, titleFont, align, left } = input.template;
  const slides: DeckSlide[] = [];
  // 표지와 순서 제목에 공통으로 쓰는 글 상자
  const heading = (y: number, h: number, size: number, color: string, bold = false): [Box, TextStyle] => [
    { x: left, y, w: W - left - 0.8, h },
    { align, valign: "middle", font: titleFont, size, color, bold },
  ];

  const cover = surface("표지", coverStyle);
  if (logo) {
    // 어두운 배경에서도 로고가 보이도록 흰 판 위에 올린다.
    const h = logo.ratio > 3 ? 3 / logo.ratio : 1;
    const w = h * logo.ratio;
    const x = align === "left" ? left + 0.2 : (W - w) / 2;
    cover.elements.push(
      { kind: "shape", id: nextDeckId(), x: x - 0.2, y: 0.8, w: w + 0.4, h: h + 0.4, fill: "FFFFFF", radius: 0.12 },
      { kind: "image", id: nextDeckId(), x, y: 1, w, h, data: logo.data },
    );
  }
  cover.elements.push(textEl(input.serviceName, ...heading(2.7, 1.5, fitSize(input.serviceName, [[14, 60], [24, 48]], 36), coverStyle.title, true)));
  const date = dateLabel(input.serviceDate);
  if (date) cover.elements.push(textEl(date, ...heading(4.3, 0.7, 26, coverStyle.sub)));
  if (input.churchName) cover.elements.push(textEl(input.churchName, ...heading(6.1, 0.6, 22, coverStyle.sub)));
  slides.push(cover);

  for (const { item, detail, leader, blocks } of input.items) {
    const slide = surface(item, pageStyle);
    if (detail) {
      slide.elements.push(
        textEl(item, ...heading(1.2, 0.9, fitSize(item, [[20, 34]], 26), pageStyle.label, true)),
        textEl(detail, ...heading(2.2, 3, fitSize(detail, [[14, 60], [28, 48], [60, 36]], 28), pageStyle.title, true)),
      );
    } else {
      slide.elements.push(textEl(item, ...heading(2, 3, fitSize(item, [[12, 66], [24, 50]], 36), pageStyle.title, true)));
    }
    if (leader) slide.elements.push(textEl(leader, ...heading(5.5, 0.8, 28, pageStyle.muted)));
    slides.push(slide);

    for (const block of blocks) {
      if ("hymn" in block) {
        for (let page = 1; page <= block.pages; page++) {
          let data: string;
          try {
            ({ data } = await onchurchWorshipPpt.hymnSlide(block.hymn, page));
          } catch {
            throw new Error(`${block.title} 악보 ${page}쪽을 불러오지 못했어요. 연결 상태를 확인해 주세요.`);
          }
          slides.push({ id: nextDeckId(), name: `${block.title} ${page}쪽`, bg: "FFFFFF", elements: [{ kind: "image", id: nextDeckId(), x: 0, y: 0, w: W, h: H, data }] });
        }
        continue;
      }
      if ("images" in block) {
        for (const file of block.images) {
          const { data, ratio } = await imageData(file);
          const w = Math.min(W, H * ratio);
          const h = w / ratio;
          slides.push({ id: nextDeckId(), name: block.title, bg: "FFFFFF", elements: [{ kind: "image", id: nextDeckId(), x: (W - w) / 2, y: (H - h) / 2, w, h, data }] });
        }
        continue;
      }
      const { labeled, centered, spacing, pages } = layoutText(block);
      const longestLabel = Math.max(0, ...pages.flat().map((r) => r.label.length));
      const labelW = !block.verses || longestLabel > 3 ? 1.4 : 0.9;
      for (const page of pages) {
        const body = surface(block.title, pageStyle);
        body.elements.push(textEl(block.title, { x: 0.8, y: 0.5, w: W - 1.6, h: 0.65 }, { align: centered ? "center" : "left", valign: "middle", font: titleFont, size: fitSize(block.title, [[30, 24]], 18), bold: true, color: pageStyle.label }));
        const textX = labeled ? 0.8 + labelW : 0.8;
        // 간격은 문단 간격으로 넣는다. 표의 행 높이로 만들면 이를 무시하는 프로그램에서 절이 붙어 보인다.
        const gapAfter = (i: number) => (i < page.length - 1 ? spacing.gap : 0);
        if (labeled) {
          // 번호·역할은 왼쪽 상자에 따로 넣고, 본문 줄 수만큼 아래를 띄워 다음 절의 첫 줄과 높이를 맞춘다.
          body.elements.push(textEl(
            page.map((row, i) => ({ text: row.label || "\u00a0", after: (row.lines.length - 1) * spacing.line + gapAfter(i) })),
            { x: 0.8, y: BODY_Y, w: labelW, h: BODY_H },
            { align: "left", valign: "top", font: BODY_FONT, size: 22, line: spacing.line, bold: true, color: pageStyle.label },
          ));
        }
        body.elements.push(textEl(
          page.flatMap((row, i) => row.lines.map((text, k) => ({ text, bold: isCongregation(row.label), after: k === row.lines.length - 1 ? gapAfter(i) : 0 }))),
          { x: textX, y: BODY_Y, w: W - 0.8 - textX, h: BODY_H },
          { align: centered ? "center" : "left", valign: centered ? "middle" : "top", font: BODY_FONT, size: BODY_TEXT.size, line: spacing.line, color: pageStyle.text },
        ));
        slides.push(body);
      }
    }
  }

  const safeName = [input.serviceDate, input.serviceName].filter(Boolean).join(" ").replace(/[\\/:*?"<>|]/g, "").trim();
  return { title: `${input.churchName} ${input.serviceName}`.trim(), fileName: `${safeName || "예배"}.pptx`, slides };
}

export async function exportWorshipDeck(deck: WorshipDeck): Promise<{ file: Blob; fileName: string }> {
  const { default: PptxGenJS } = await import("pptxgenjs");
  const pptx = new PptxGenJS();
  pptx.layout = "LAYOUT_WIDE";
  pptx.title = deck.title;
  for (const s of deck.slides) {
    const slide = pptx.addSlide();
    slide.background = { color: s.bg };
    for (const el of s.elements) {
      const box = { x: el.x, y: el.y, w: el.w, h: el.h };
      if (el.kind === "shape") {
        if (el.radius) slide.addShape("roundRect", { ...box, fill: { color: el.fill ?? "FFFFFF" }, rectRadius: el.radius });
        else if (el.fill) slide.addShape("rect", { ...box, fill: { color: el.fill } });
        else if (el.line) slide.addShape("rect", { ...box, line: { color: el.line.color, width: el.line.width } });
      } else if (el.kind === "image") {
        slide.addImage({ data: el.data, ...box });
      } else {
        // 줄마다 문단을 나눈다. pptxgenjs 의 softBreakBefore 는 잘못된 XML 을 만들어 PowerPoint 가 파일을 복구하려 하므로 쓰지 않는다.
        slide.addText(
          el.paras.map((p, i) => ({
            text: p.text || "\u00a0",
            options: { breakLine: i < el.paras.length - 1, bold: p.bold ?? el.bold, paraSpaceAfter: p.after || undefined },
          })),
          { ...box, margin: 0, align: el.align, valign: el.valign, fontFace: el.font, fontSize: el.size, color: el.color, bold: el.bold, lineSpacing: el.line },
        );
      }
    }
  }
  const data = (await pptx.write({ outputType: "arraybuffer" })) as ArrayBuffer;
  return {
    file: new Blob([data], { type: "application/vnd.openxmlformats-officedocument.presentationml.presentation" }),
    fileName: deck.fileName,
  };
}
