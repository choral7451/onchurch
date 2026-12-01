import hymnSlideCounts from "./hymnal-slide-counts.json";
import driveReadingSlides from "./drive-responsive-reading-slides.json";
import supplementalReadingPages from "./supplemental-responsive-reading-pages.json";
import type { BibleRangeResult } from "@/lib/api-client";
import { isValidRange, parseReferences, rangeLabel, type BibleRange } from "@/lib/bible-text";

// 예배 PPT 에 넣을 자료. 성경 본문은 서버에서 필요한 구절만 받고,
// 직접 등록한 자료는 브라우저에 보관하고, 찬송가 악보가 없으면 작은자료실의 배경 있는 자료를 사용한다.

type Material = { text: string } | { images: File[] };

export type Materials = {
  hymns: Map<number, File[]>;
  readings: Map<number, Material>;
  creed: Material | null;
};

export const EMPTY_MATERIALS: Materials = { hymns: new Map(), readings: new Map(), creed: null };

export type ContentBlock = { title: string } & ({ paragraphs: string[]; verses?: boolean } | { images: File[] } | { hymn: number; pages: number } | { readingImageUrls: string[] });
/** 서버에서 받은 구절(키는 rangeLabel). 아직 없으면 불러오는 중이다. */
export type VerseEntry = ({ version: string } & BibleRangeResult) | { error: string };
export type VerseLookup = Map<string, VerseEntry>;

export type ContentNote = { ok: boolean; text: string };

export const READING_FOLDER_URL = "https://drive.google.com/drive/folders/1PD8o9YUkprPGBmGD1B6QVXfix7BesdpT";
export const SUPPLEMENTAL_READING_FOLDER_URL = "https://drive.google.com/drive/folders/1-WKnF_vQ5aiCAmwEs5rls83No6jDyzRw";
const builtInReadings = new Map<number, string[]>(
  Object.entries(driveReadingSlides).map(([number, ids]) => [
    Number(number),
    ids.map((id) => `https://drive.usercontent.google.com/download?id=${id}&export=download`),
  ]),
);
for (const [number, pages] of Object.entries(supplementalReadingPages)) {
  builtInReadings.set(Number(number), Array.from({ length: pages }, (_, index) =>
    `/worship-reading-slides/${number}/${index + 1}.jpg`,
  ));
}
export const BUILT_IN_READING_NUMBERS = [...builtInReadings.keys()].sort((a, b) => a - b);

export function readingNumber(row: { item: string; detail: string }): number {
  const label = `${row.item} ${row.detail}`;
  return Number(
    row.detail.match(/^\s*(?:교독문?\s*)?(?:제\s*)?(\d{1,3})(?!\d)/)?.[1] ??
    label.match(/교독문?\s*[:：]?\s*(?:제\s*)?(\d{1,3})(?!\d)/)?.[1] ??
    0,
  );
}

// 《신편찬송가》의 사도신경을 현대 맞춤법과 띄어쓰기로 표기했다.
// https://ko.wikisource.org/wiki/신편찬송가/사도신경
const BUILT_IN_CREED = [
  "전능하사 천지를 만드신\n하느님 아버지를 내가 믿사오며,",
  "그 외아들 우리 주\n예수 그리스도를 믿사오니,",
  "이는 성신으로 잉태하사\n동정녀 마리아에게 나시고,",
  "본디오 빌라도에게 고난을 받으사,",
  "십자가에 못 박혀 죽으시고,",
  "장사한 지 사흘 만에\n죽은 자 가운데서 다시 살아나시며,",
  "하늘에 오르사 전능하신\n하느님 우편에 앉아 계시다가,",
  "저리로서 산 자와\n죽은 자를 심판하러 오시리라.",
  "성신을 믿사오며, 거룩한 공회와\n성도가 서로 교통하는 것과,",
  "죄를 사하여 주시는 것과,\n몸이 다시 사는 것과,\n영원히 사는 것을 믿삽나이다.",
  "아멘",
];

const LAST_HYMN = 645;
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

// 찬송가 악보로 보는 파일 이름: 21.jpg, 021-1.png, 찬송가 21장.jpg, 21장 제목.jpg
// '11월 29일.jpg', '2026-11-29.jpg' 같은 주보 사진은 해당하지 않는다.
function hymnNumber(name: string): number {
  const base = name.replace(/\.[^.]+$/, "").trim();
  const n = Number(base.match(/^(?:새?찬송가?)?[\s_-]*0*(\d{1,3})(?!\d)(?:장.*|[\s_-]*\(?\d?\)?)$/)?.[1] ?? 0);
  return n >= 1 && n <= LAST_HYMN ? n : 0;
}

/** 주보가 아니라 자료 파일인지. true 인 파일은 절대 서버(GPT)로 보내지 않는다. */
export function isMaterialFile(file: File): boolean {
  const name = file.name.normalize("NFC");
  if (/\.txt$/i.test(name)) return true;
  if (/주보/.test(name)) return false;
  return /찬송|교독|사도신경|성경/.test(name) || (IMAGE_TYPES.includes(file.type) && hymnNumber(name) > 0);
}

async function readText(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("euc-kr").decode(bytes); // 브라우저의 euc-kr 은 CP949 까지 읽는다
  }
}

/** 고른 파일을 이름과 내용으로 나눠 기존 자료에 더한다. groups 는 보관할 파일(자료별), ignored 는 알아볼 수 없는 파일 이름. */
export async function addMaterials(current: Materials, files: File[]): Promise<{ materials: Materials; groups: Map<string, File[]>; ignored: string[] }> {
  const next: Materials = { ...current, hymns: new Map(current.hymns), readings: new Map(current.readings) };
  const ignored: string[] = [];
  const groups = new Map<string, File[]>();
  const keep = (key: string, file: File) => groups.set(key, [...(groups.get(key) ?? []), file]);
  const hymns = new Map<number, File[]>();
  const readings = new Map<number, File[]>();
  const creed: File[] = [];
  const push = (map: Map<number, File[]>, key: number, file: File) => map.set(key, [...(map.get(key) ?? []), file]);
  // 한 곡이 여러 장이면(021-1, 021-2 …) 파일 이름 순서대로 넣는다.
  const sorted = files.slice().sort((a, b) => a.name.localeCompare(b.name, "ko", { numeric: true }));

  for (const file of sorted) {
    const name = file.name.normalize("NFC"); // 맥에서 만든 파일은 한글 자모가 나뉘어 있다
    const number = Number(name.match(/\d+/)?.[0] ?? 0);
    const isReading = name.includes("교독") && number > 0;
    const isCreed = name.includes("사도신경");
    if (IMAGE_TYPES.includes(file.type)) {
      const hymn = hymnNumber(name);
      if (isCreed) {
        creed.push(file);
        keep("creed", file);
      } else if (isReading) {
        push(readings, number, file);
        keep(`reading:${number}`, file);
      } else if (hymn) {
        push(hymns, hymn, file);
        keep(`hymn:${hymn}`, file);
      } else ignored.push(name);
    } else if (/\.txt$/i.test(name)) {
      const text = await readText(file);
      if (isCreed) {
        next.creed = { text };
        keep("creed", file);
      } else if (isReading) {
        next.readings.set(number, { text });
        keep(`reading:${number}`, file);
      } else ignored.push(name);
    } else {
      ignored.push(name);
    }
  }
  hymns.forEach((images, n) => next.hymns.set(n, images));
  readings.forEach((images, n) => next.readings.set(n, { images }));
  if (creed.length > 0) next.creed = { images: creed };
  return { materials: next, groups, ignored };
}

function textBlock(title: string, text: string): ContentBlock {
  return { title, paragraphs: text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean) };
}

function fromMaterial(title: string, material: Material | null | undefined, hint: string): { block: ContentBlock | null; note: ContentNote } {
  if (!material) return { block: null, note: { ok: false, text: `${title} 자료가 없어요 (${hint})` } };
  if ("images" in material) return { block: { title, images: material.images }, note: { ok: true, text: `${title} 이미지 ${material.images.length}장` } };
  return { block: textBlock(title, material.text), note: { ok: true, text: `${title} 본문` } };
}

/** 이 줄에 넣을 성경 장절. 직접 입력했거나 교독문·사도신경·찬송·설교 순서면 넣지 않는다. */
export function bibleRanges(row: { item: string; detail: string; text: string }): BibleRange[] {
  const label = `${row.item} ${row.detail}`.trim();
  if (row.text.trim() || /교독|사도신경|신앙\s*고백|찬송|송영/.test(label)) return [];
  // 설교 제목 옆의 장절은 보통 성경봉독에서 이미 읽은 본문이라 다시 넣지 않는다.
  if (/설교|말씀\s*선포/.test(row.item)) return [];
  return parseReferences(label);
}

/** 순서 한 줄에 맞는 내용을 찾는다. 직접 입력한 내용이 있으면 그것만 쓴다. */
export function findContent(row: { item: string; detail: string; text: string }, materials: Materials, verses: VerseLookup): { blocks: ContentBlock[]; notes: ContentNote[] } {
  const label = `${row.item} ${row.detail}`.trim();
  if (row.text.trim()) return { blocks: [textBlock(row.detail.trim() || row.item.trim(), row.text)], notes: [{ ok: true, text: "직접 입력한 내용" }] };

  const collect = (found: { block: ContentBlock | null; note: ContentNote }[]) => ({
    blocks: found.flatMap((f) => (f.block ? [f.block] : [])),
    notes: found.map((f) => f.note),
  });

  if (/교독/.test(label)) {
    const n = readingNumber(row);
    if (!n) return { blocks: [], notes: [{ ok: false, text: "교독문 번호를 입력하거나 선택해 주세요" }] };
    const title = `교독문 ${n}번`;
    const uploaded = materials.readings.get(n);
    if (uploaded) return collect([fromMaterial(title, uploaded, "")]);
    const readingImageUrls = builtInReadings.get(n);
    if (!readingImageUrls) {
      return collect([fromMaterial(title, undefined, `기본 교독문에 없음 · 등록 파일 예: 교독문 ${n}.txt`)]);
    }
    return collect([{
      block: { title, readingImageUrls },
      note: { ok: true, text: `${title} 이미지 ${readingImageUrls.length}장` },
    }]);
  }
  if (/사도신경|신앙\s*고백/.test(label)) {
    if (materials.creed) return collect([fromMaterial("사도신경", materials.creed, "")]);
    return collect([{
      block: { title: "사도신경", paragraphs: BUILT_IN_CREED },
      note: { ok: true, text: "신편찬송가 · 사도신경" },
    }]);
  }
  if (/찬송|송영/.test(label) || (/찬양/.test(row.item) && /^\s*\d+\s*장/.test(row.detail))) {
    const marked = [...label.matchAll(/(?:^|[^\d])(\d{1,3})\s*장/g)].map((m) => Number(m[1]));
    const numbers = marked.length > 0 ? marked : [Number(row.detail.match(/^\D{0,6}(\d{1,3})(?!\d)/)?.[1] ?? 0)];
    const valid = [...new Set(numbers)].filter((n) => n >= 1 && n <= LAST_HYMN);
    if (!valid.length) return { blocks: [], notes: [{ ok: false, text: "새찬송가 장 번호(1~645)를 확인해 주세요." }] };
    return collect(valid.map((n) => {
      const images = materials.hymns.get(n);
      const title = `새찬송가 ${n}장`;
      if (images) return fromMaterial(title, { images }, "");
      const pages = hymnSlideCounts[n - 1];
      return { block: { title, hymn: n, pages }, note: { ok: true, text: `${title} 악보 ${pages}장` } };
    }));
  }
  const blocks: ContentBlock[] = [];
  const notes: ContentNote[] = [];
  for (const range of bibleRanges(row)) {
    const title = rangeLabel(range);
    if (!isValidRange(range)) {
      notes.push({ ok: false, text: `${title} — 장절을 확인해 주세요` });
      continue;
    }
    const entry = verses.get(title);
    if (!entry) {
      notes.push({ ok: true, text: `${title} 본문을 불러오는 중…` });
      continue;
    }
    if ("error" in entry) {
      notes.push({ ok: false, text: `${title} — ${entry.error}` });
      continue;
    }
    const { version, paragraphs, missing, truncated } = entry;
    if (paragraphs.length > 0) {
      blocks.push({ title, paragraphs, verses: true });
      notes.push({ ok: true, text: `${title} 본문 (${version})` });
    }
    if (truncated) notes.push({ ok: false, text: `${title} — 앞부분 ${paragraphs.length}절까지만 들어가요` });
    if (missing.length > 0) notes.push({ ok: false, text: `찾지 못한 절: ${missing.slice(0, 5).join(", ")}${missing.length > 5 ? ` 외 ${missing.length - 5}곳` : ""}` });
  }
  return { blocks, notes };
}

// 본문 글자 배치(pt). 줄 간격을 고정값으로 넣어 글꼴이 바뀌어도 한 장에 들어가는 분량이 같다.
export const BODY_TEXT = { size: 34, height: 396 };
type Spacing = { line: number; gap: number };
const LEFT_SPACING: Spacing = { line: 48, gap: 26 };
// 사도신경처럼 짧은 줄을 가운데에 놓을 때는 줄 사이를 더 벌린다.
const CENTER_SPACING: Spacing = { line: 58, gap: 24 };
// 한 줄 너비. 한글 1칸, 공백·숫자·기호는 약 반 칸으로 센다.
const LINE_WIDTH = 22;

/** 본문 한 문단. label 은 왼쪽 칸에 따로 넣는 절 번호나 교독 역할(없으면 빈 문자열). */
export type TextRow = { label: string; lines: string[] };
export type TextLayout = {
  // 왼쪽 칸(절 번호·교독 역할)이 있는지
  labeled: boolean;
  // 사도신경이거나 모든 줄이 짧으면 가운데 정렬한다.
  centered: boolean;
  spacing: Spacing;
  pages: TextRow[][];
};

const VERSE_LABEL = /^((?:\d+:)?\d+(?:-\d+)?)\s+(?=\S)/;
const SPEAKER_LABEL = /^(인도자|사회자|회중|성도|다\s?같이|다\s?함께)\s*[·:：]\s*(?=\S)/;

/** 함께 읽는 줄(굵게 표시) */
export function isCongregation(label: string): boolean {
  return /^(회중|성도|다)/.test(label);
}

function textWidth(text: string): number {
  let width = 0;
  for (const ch of text) width += /[ᄀ-￿]/.test(ch) ? 1 : 0.55;
  return width;
}

// 낱말 중간에서 끊기지 않게 띄어쓰기에서 줄을 바꾼다. 한 줄보다 긴 낱말만 글자 수로 자른다.
function wrap(text: string): string[] {
  const lines: string[] = [];
  let current = "";
  for (const word of text.split(/\s+/).flatMap((w) => (textWidth(w) > LINE_WIDTH ? w.match(new RegExp(`.{1,${LINE_WIDTH}}`, "gu")) ?? [] : [w]))) {
    const joined = current ? `${current} ${word}` : word;
    if (current && textWidth(joined) > LINE_WIDTH) {
      lines.push(current);
      current = word;
    } else current = joined;
  }
  return current ? [...lines, current] : lines;
}

function rowsHeight(rows: TextRow[], { line, gap }: Spacing): number {
  return rows.reduce((sum, r) => sum + r.lines.length * line, 0) + Math.max(0, rows.length - 1) * gap;
}

function fillPages(groups: TextRow[][], height: number, spacing: Spacing): TextRow[][] {
  const pages: TextRow[][] = [];
  for (const group of groups) {
    const last = pages[pages.length - 1];
    if (last && rowsHeight([...last, ...group], spacing) <= height) last.push(...group);
    else pages.push([...group]);
  }
  return pages;
}

/** 본문을 줄과 슬라이드로 나눈다. 교독의 인도자·회중은 되도록 같은 장에 둔다. */
export function layoutText(block: { title: string; paragraphs: string[]; verses?: boolean }): TextLayout {
  const parsed = block.paragraphs.map((paragraph) => {
    const match = paragraph.match(block.verses ? VERSE_LABEL : SPEAKER_LABEL);
    const text = match ? paragraph.slice(match[0].length) : paragraph;
    const phrases = text.split("\n");
    return { label: match?.[1] ?? "", lines: phrases.flatMap(wrap), short: phrases.every((p) => textWidth(p) <= LINE_WIDTH) };
  });
  const labeled = parsed.some((r) => r.label);
  const centered = !labeled && (/사도신경|신앙\s*고백/.test(block.title) || parsed.every((r) => r.short));
  const spacing = centered ? CENTER_SPACING : LEFT_SPACING;
  const maxLines = Math.floor(BODY_TEXT.height / spacing.line);

  const groups: TextRow[][] = [];
  for (const { label, lines } of parsed) {
    // 한 장보다 긴 문단은 나눠 담고, 이어지는 장에는 번호를 다시 쓰지 않는다.
    for (let i = 0; i < lines.length; i += maxLines) {
      const row = { label: i === 0 ? label : "", lines: lines.slice(i, i + maxLines) };
      const last = groups[groups.length - 1];
      const answers = i === 0 && isCongregation(label) && last?.length === 1 && /^(인도자|사회자)$/.test(last[0].label);
      if (answers && rowsHeight([...last, row], spacing) <= BODY_TEXT.height) last.push(row);
      else groups.push([row]);
    }
  }
  // 장수를 늘리지 않으면서 분량을 고르게 나눠, 마지막 장에 한 줄만 남는 일을 줄인다.
  let pages = fillPages(groups, BODY_TEXT.height, spacing);
  const count = pages.length;
  for (let height = BODY_TEXT.height - 6; height > 0; height -= 6) {
    const next = fillPages(groups, height, spacing);
    if (next.length > count) break;
    pages = next;
  }
  return { labeled, centered, spacing, pages };
}

export function slideCount(blocks: ContentBlock[]): number {
  return blocks.reduce((n, b) => {
    if ("hymn" in b) return n + b.pages;
    if ("readingImageUrls" in b) return n + b.readingImageUrls.length;
    return n + ("images" in b ? b.images.length : layoutText(b).pages.length);
  }, 0);
}
