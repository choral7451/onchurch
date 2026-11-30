// 사용자가 고른 성경 텍스트 파일을 브라우저에서 읽어 장절로 찾는다. 본문은 저장하거나 서버로 보내지 않는다.

// [파일에서 쓰는 약칭, 전체 이름, 그 밖의 이름…] — 성경 순서대로
const BOOKS: string[][] = [
  ["창", "창세기"], ["출", "출애굽기"], ["레", "레위기"], ["민", "민수기"], ["신", "신명기"], ["수", "여호수아"], ["삿", "사사기"], ["룻", "룻기"],
  ["삼상", "사무엘상"], ["삼하", "사무엘하"], ["왕상", "열왕기상"], ["왕하", "열왕기하"], ["대상", "역대상"], ["대하", "역대하"],
  ["스", "에스라"], ["느", "느헤미야"], ["에", "에스더"], ["욥", "욥기"], ["시", "시편"], ["잠", "잠언"], ["전", "전도서"], ["아", "아가"],
  ["사", "이사야"], ["렘", "예레미야"], ["애", "예레미야애가", "예레미야 애가"], ["겔", "에스겔"], ["단", "다니엘"], ["호", "호세아"], ["욜", "요엘"],
  ["암", "아모스"], ["옵", "오바댜"], ["욘", "요나"], ["미", "미가"], ["나", "나훔"], ["합", "하박국"], ["습", "스바냐"], ["학", "학개"], ["슥", "스가랴"], ["말", "말라기"],
  ["마", "마태복음", "마태"], ["막", "마가복음", "마가"], ["눅", "누가복음", "누가"], ["요", "요한복음", "요한"], ["행", "사도행전"], ["롬", "로마서"],
  ["고전", "고린도전서"], ["고후", "고린도후서"], ["갈", "갈라디아서"], ["엡", "에베소서"], ["빌", "빌립보서"], ["골", "골로새서"],
  ["살전", "데살로니가전서"], ["살후", "데살로니가후서"], ["딤전", "디모데전서"], ["딤후", "디모데후서"], ["딛", "디도서"], ["몬", "빌레몬서"],
  ["히", "히브리서"], ["약", "야고보서"], ["벧전", "베드로전서"], ["벧후", "베드로후서"], ["요일", "요한일서", "요한1서"], ["요이", "요한이서", "요한2서"],
  ["요삼", "요한삼서", "요한3서"], ["유", "유다서"], ["계", "요한계시록", "계시록"],
];
const BOOK_INDEX = new Map(BOOKS.flatMap((names, i) => names.map((n) => [n, i] as const)));

type Verse = { chapter: number; from: number; to: number; text: string };
export type Bible = { version: string | null; books: Verse[][]; count: number };

/** 책·장·절 범위. to 가 Infinity 면 장 끝까지. */
export type BibleRange = { book: number; fromChapter: number; from: number; toChapter: number; to: number };

// 한 순서에 넣는 최대 절 수. 긴 본문을 통째로 옮기지 않도록 막는다.
export const MAX_VERSES = 60;

/**
 * '창1:1 본문' 형식을 읽는다. 시중 파일에서 보이는 아래 모양도 처리한다.
 * - '신6:18-19 본문' 합쳐진 절
 * - 새 책의 1:1 이 앞 책 마지막 줄 끝에 붙어 있음
 * - '창35:본문' 절 번호 없음: 같은 장이면 앞 절의 이어지는 글, 새 장이면 1절(바로 뒤에 1절이 있으면 제목이라 버린다)
 */
export function parseBible(source: string): Bible {
  const books: Verse[][] = BOOKS.map(() => []);
  const lines: string[] = [];
  for (const raw of source.split(/\r?\n/)) {
    let line = raw.trim();
    if (!line) continue;
    const head = line.match(/^([가-힣]{1,2})\d+:/);
    const book = head ? BOOK_INDEX.get(head[1]) : undefined;
    const next = book !== undefined ? BOOKS[book + 1]?.[0] : undefined;
    if (head && next) {
      const at = line.indexOf(`${next}1:`, head[0].length);
      if (at > 0) {
        lines.push(line.slice(0, at));
        line = line.slice(at);
      }
    }
    lines.push(line);
  }

  const HEAD = /^([가-힣]{1,2})(\d+):(?:(\d+)(?:-(\d+))?(?=\s))?/;
  let prev: { book: number; verse: Verse } | null = null;
  let count = 0;
  lines.forEach((line, i) => {
    const m = line.match(HEAD);
    const book = m ? BOOK_INDEX.get(m[1]) : undefined;
    if (!m || book === undefined) return;
    const chapter = Number(m[2]);
    const text = line.slice(m[0].length).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
    let from = m[3] ? Number(m[3]) : 1;
    if (!m[3]) {
      if (prev && prev.book === book && prev.verse.chapter === chapter) {
        prev.verse.text = `${prev.verse.text} ${text}`.trim();
        return;
      }
      if (lines[i + 1]?.startsWith(`${m[1]}${m[2]}:1 `)) return;
      from = 1;
    }
    const verse: Verse = { chapter, from, to: m[4] ? Number(m[4]) : from, text };
    books[book].push(verse);
    prev = { book, verse };
    count++;
  });

  // 파일 이름은 틀릴 수 있어 본문의 표현 차이(요 3:16)로 번역본을 가린다.
  const sample = books[BOOK_INDEX.get("요")!].find((v) => v.chapter === 3 && v.from === 16)?.text ?? "";
  const version = /저를\s*믿는/.test(sample) ? "개역한글" : /그를\s*믿는.*않고/.test(sample) ? "개역개정" : null;
  return { version, books, count };
}

const NAMES = [...BOOK_INDEX.keys()].sort((a, b) => b.length - a.length).join("|");
const DASH = "[-~–—∼〜]";
const SEP = "\\s*([:：]|장|편)\\s*";
const NOT_CHAPTER = "(?!\\d|\\s*(?:[:：]|장|편))";
const REFERENCE = new RegExp(
  `(?:^|[^가-힣])(${NAMES})\\s*(\\d{1,3})${SEP}` +
    `(?:(\\d{1,3})\\s*절?(?:\\s*${DASH}\\s*(?:(\\d{1,3})${SEP})?(\\d{1,3})${NOT_CHAPTER}\\s*절?)?` +
    `((?:\\s*,\\s*\\d{1,3}${NOT_CHAPTER}\\s*절?(?:\\s*${DASH}\\s*\\d{1,3}${NOT_CHAPTER}\\s*절?)?)*))?`,
  "g",
);

/** '시편 23:1-6', '요 3장 16절', '마 5:1-3, 7', '창 1:1-2:3', '시편 23편' 같은 표기를 찾는다. */
export function parseReferences(text: string): BibleRange[] {
  const result: BibleRange[] = [];
  for (const m of text.matchAll(REFERENCE)) {
    const book = BOOK_INDEX.get(m[1])!;
    const chapter = Number(m[2]);
    if (!m[4]) {
      // '요 3:' 처럼 절이 빠진 표기는 장 전체로 넘겨짚지 않는다.
      if (m[3] === "장" || m[3] === "편") result.push({ book, fromChapter: chapter, from: 1, toChapter: chapter, to: Infinity });
      continue;
    }
    const from = Number(m[4]);
    const toChapter = m[5] ? Number(m[5]) : chapter;
    result.push({ book, fromChapter: chapter, from, toChapter, to: m[7] ? Number(m[7]) : from });
    for (const extra of (m[8] ?? "").matchAll(new RegExp(`(\\d+)\\s*절?(?:\\s*${DASH}\\s*(\\d+))?`, "g"))) {
      result.push({ book, fromChapter: toChapter, from: Number(extra[1]), toChapter, to: Number(extra[2] ?? extra[1]) });
    }
  }
  return result;
}

export function rangeLabel(r: BibleRange): string {
  const start = `${BOOKS[r.book][1]} ${r.fromChapter}`;
  if (r.to === Infinity) return `${start}${BOOKS[r.book][0] === "시" ? "편" : "장"}`;
  if (r.toChapter !== r.fromChapter) return `${start}:${r.from}-${r.toChapter}:${r.to}`;
  return `${start}:${r.from}${r.to === r.from ? "" : `-${r.to}`}`;
}

/** 범위의 본문과, 파일에 없어 빠진 절을 함께 돌려준다. */
export function findVerses(bible: Bible, r: BibleRange): { paragraphs: string[]; missing: string[]; truncated: boolean } {
  const verses = bible.books[r.book];
  const picked: Verse[] = [];
  const missing: string[] = [];
  if (r.toChapter < r.fromChapter || (r.toChapter === r.fromChapter && r.to < r.from)) return { paragraphs: [], missing: [rangeLabel(r)], truncated: false };
  for (let ch = r.fromChapter; ch <= r.toChapter; ch++) {
    const inChapter = verses.filter((v) => v.chapter === ch);
    if (inChapter.length === 0) {
      missing.push(`${BOOKS[r.book][0]} ${ch}장`);
      break;
    }
    const start = ch === r.fromChapter ? r.from : 1;
    const end = ch === r.toChapter && r.to !== Infinity ? r.to : Math.max(...inChapter.map((v) => v.to));
    const found = inChapter.filter((v) => v.to >= start && v.from <= end);
    for (let n = start; n <= end; n++) {
      if (!found.some((v) => v.from <= n && n <= v.to)) missing.push(`${BOOKS[r.book][0]} ${ch}:${n}`);
    }
    picked.push(...found);
    if (picked.length > MAX_VERSES) break;
  }
  const crossing = r.fromChapter !== r.toChapter;
  return {
    paragraphs: picked.slice(0, MAX_VERSES).map((v) => `${crossing ? `${v.chapter}:` : ""}${v.from}${v.to > v.from ? `-${v.to}` : ""} ${v.text}`),
    missing,
    truncated: picked.length > MAX_VERSES,
  };
}
