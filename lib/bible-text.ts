// 주보에 적힌 성경 장절 표기를 찾는다. 본문은 서버에서 필요한 구절만 받아 온다.

// [약칭, 전체 이름, 그 밖의 이름…] — 성경 순서대로. 순번이 서버(worship-ppt/bible-text.ts)의 book 번호와 같아야 한다.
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

/** 책·장·절 범위. to 가 null 이면 장 끝까지. */
export type BibleRange = { book: number; fromChapter: number; from: number; toChapter: number; to: number | null };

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
      if (m[3] === "장" || m[3] === "편") result.push({ book, fromChapter: chapter, from: 1, toChapter: chapter, to: null });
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
  if (r.to === null) return `${start}${BOOKS[r.book][0] === "시" ? "편" : "장"}`;
  if (r.toChapter !== r.fromChapter) return `${start}:${r.from}-${r.toChapter}:${r.to}`;
  return `${start}:${r.from}${r.to === r.from ? "" : `-${r.to}`}`;
}

/** 서버가 받는 범위 안의 장절인지(장 150, 절 200까지). 잘못 읽은 숫자를 걸러낸다. */
export function isValidRange(r: BibleRange): boolean {
  const within = (n: number, max: number) => n >= 1 && n <= max;
  return within(r.fromChapter, 150) && within(r.toChapter, 150) && within(r.from, 200) && (r.to === null || within(r.to, 200));
}
