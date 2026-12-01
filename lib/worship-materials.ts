import hymnSlideCounts from "./hymnal-slide-counts.json";
import responsiveReadings from "./sinpyeon-responsive-readings.json";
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

export type ContentBlock = { title: string } & ({ paragraphs: string[]; source: string | null } | { images: File[] } | { hymn: number; pages: number });
/** 서버에서 받은 구절(키는 rangeLabel). 아직 없으면 불러오는 중이다. */
export type VerseEntry = ({ version: string } & BibleRangeResult) | { error: string };
export type VerseLookup = Map<string, VerseEntry>;

export type ContentNote = { ok: boolean; text: string };

// 조선예수교장로회총회 종교교육부 《신편찬송가》의 위키문헌 전사본.
export const RESPONSIVE_READING_SOURCE_URL = "https://ko.wikisource.org/wiki/신편찬송가/성경교독";
export const CREED_SOURCE_URL = "https://ko.wikisource.org/wiki/신편찬송가/사도신경";
const SINPYEON_SOURCE = "조선예수교장로회총회 종교교육부 · 신편찬송가";
const builtInReadings = new Map(responsiveReadings.map(({ title, paragraphs }) => [`신편찬송가 · ${title}`, paragraphs]));
export const BUILT_IN_READING_TITLES = [...builtInReadings.keys()];

// 같은 책의 사도신경을 현대 맞춤법과 띄어쓰기로 표기했다.
const BUILT_IN_CREED = [
  "전능하사 천지를 만드신 하느님 아버지를 내가 믿사오며,",
  "그 외아들 우리 주 예수 그리스도를 믿사오니,",
  "이는 성신으로 잉태하사 동정녀 마리아에게 나시고,",
  "본디오 빌라도에게 고난을 받으사,",
  "십자가에 못 박혀 죽으시고,",
  "장사한 지 사흘 만에 죽은 자 가운데서 다시 살아나시며,",
  "하늘에 오르사 전능하신 하느님 우편에 앉아 계시다가,",
  "저리로서 산 자와 죽은 자를 심판하러 오시리라.",
  "성신을 믿사오며, 거룩한 공회와 성도가 서로 교통하는 것과,",
  "죄를 사하여 주시는 것과, 몸이 다시 사는 것과, 영원히 사는 것을 믿삽나이다.",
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
  return { title, paragraphs: text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean), source: null };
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
    const reading = row.detail.trim();
    const paragraphs = builtInReadings.get(reading);
    if (paragraphs) {
      return collect([{
        block: { title: reading, paragraphs, source: SINPYEON_SOURCE },
        note: { ok: true, text: reading },
      }]);
    }
    const n = Number(label.match(/(\d{1,3})\s*번/)?.[1] ?? label.match(/\d{1,3}/)?.[0] ?? 0);
    if (!n) return { blocks: [], notes: [{ ok: false, text: "기본 교독문을 선택하거나 등록한 교독문 번호를 적어 주세요" }] };
    return collect([fromMaterial(`교독문 ${n}번`, materials.readings.get(n), `파일 이름 예: 교독문 ${n}.txt`)]);
  }
  if (/사도신경|신앙\s*고백/.test(label)) {
    if (materials.creed) return collect([fromMaterial("사도신경", materials.creed, "")]);
    return collect([{
      block: { title: "사도신경", paragraphs: BUILT_IN_CREED, source: SINPYEON_SOURCE },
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
      // 사용 허락 전 기관 검토용이라는 점을 슬라이드에 남긴다.
      blocks.push({ title, paragraphs, source: `성경전서 ${version}판 · 대한성서공회 · 기능 검토용` });
      notes.push({ ok: true, text: `${title} 본문 (${version})` });
    }
    if (truncated) notes.push({ ok: false, text: `${title} — 앞부분 ${paragraphs.length}절까지만 들어가요` });
    if (missing.length > 0) notes.push({ ok: false, text: `찾지 못한 절: ${missing.slice(0, 5).join(", ")}${missing.length > 5 ? ` 외 ${missing.length - 5}곳` : ""}` });
  }
  return { blocks, notes };
}

// 본문 슬라이드 한 장에 들어가는 분량(34pt 기준). 한글 1칸, 공백·숫자·기호는 약 반 칸으로 센다.
const LINE_WIDTH = 23;
const MAX_LINES = 7;

function lineCount(text: string): number {
  let width = 0;
  for (const ch of text) width += /[ᄀ-￿]/.test(ch) ? 1 : 0.55;
  return Math.max(1, Math.ceil(width / LINE_WIDTH));
}

/** 문단을 슬라이드별로 나눈다. 한 장에 안 들어가는 긴 문단은 띄어쓰기에서 자른다. */
export function paginate(paragraphs: string[]): string[][] {
  const pieces = paragraphs.flatMap((p) => {
    if (lineCount(p) <= MAX_LINES) return [p];
    const parts: string[] = [];
    let current = "";
    // 띄어쓰기 없이 아주 긴 글도 넘치지 않게 글자 수로 한 번 더 자른다.
    for (const word of p.split(" ").flatMap((w) => w.match(/.{1,100}/gu) ?? [])) {
      const joined = current ? `${current} ${word}` : word;
      if (current && lineCount(joined) > MAX_LINES) {
        parts.push(current);
        current = word;
      } else current = joined;
    }
    return current ? [...parts, current] : parts;
  });
  const pages: string[][] = [];
  let used = 0;
  for (const piece of pieces) {
    const lines = lineCount(piece);
    if (pages.length === 0 || used + lines > MAX_LINES) {
      pages.push([piece]);
      used = lines;
    } else {
      pages[pages.length - 1].push(piece);
      used += lines;
    }
  }
  return pages;
}

export function slideCount(blocks: ContentBlock[]): number {
  return blocks.reduce((n, b) => {
    if ("hymn" in b) return n + b.pages;
    return n + ("images" in b ? b.images.length : paginate(b.paragraphs).length);
  }, 0);
}
