import { isLoggedIn } from "@/lib/api-client";

// 랜딩 → 가입 전환 분석용 익명 기록(마스터 '전환 분석'). 이름·연락처나 입력한 내용은 보내지 않는다.
// 방문 한 건 = 브라우저 하나, 최대 7일. 랜딩을 보고 며칠 뒤 가입해도 처음 들어온 경로로 이어서 본다.
// 로그인한 사람(이미 가입한 교회·운영자)과 서비스 도메인이 아닌 곳(로컬·프리뷰)은 기록하지 않는다.

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "https://api-artinfokorea.com";
const HOSTS = ["everychurch.co.kr", "www.everychurch.co.kr", "onchurch.kr", "www.onchurch.kr"];
// "onchurch." 로 시작하면 다른 탭의 로그인 감지(storage 이벤트)가 깨어나므로 다른 접두사를 쓴다.
const STORAGE_KEY = "oc-visit";
const VISIT_MS = 7 * 24 * 60 * 60 * 1000;
const REVISIT_MS = 30 * 60 * 1000;
const BATCH = 30;
const ENTRY_CLICK_MS = 60_000; // 가입 버튼을 누른 지 이 시간 안에 가입 화면이 뜨면 그 버튼으로 들어온 것으로 본다.

export type LandingInfo = { version: string; headline: string; sections: { key: string; label: string }[] };

export type TrackEvent = {
  name:
    | "section_view"
    | "click_signup"
    | "click_contact"
    | "click_site"
    | "click_other"
    | "signup_visit"
    | "signup_step"
    | "signup_field"
    | "signup_error"
    | "signup_complete";
  key: string;
  label?: string;
  section?: string;
  pos?: number;
  seconds?: number;
};

type SignupEntry = { key: string; label: string; section?: string };
/** 가입 화면 버전 — 단계 구성으로 만든 값이라 가입 단계가 바뀌면 새 버전이 된다 */
export type SignupFormInfo = { version: string; label: string };

type Visit = {
  id: string;
  startedAt: number;
  lastAt: number;
  visitCount: number;
  seconds: number;
  loadMs?: number;
  source: Record<string, string | undefined>;
  landing?: LandingInfo;
  /** 랜딩에서 마지막으로 누른 가입 버튼 */
  signupClick?: SignupEntry & { at: number };
  /** 가입 화면에 처음 들어온 경로와, 거기서 실제로 본 누적 시간 */
  signup?: SignupEntry & { seconds: number };
  /** 처음 본 가입 화면 버전 */
  signupForm?: SignupFormInfo;
};

let visit: Visit | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
const pending = new Map<string, TrackEvent>();

function newId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  // 구형 인앱 브라우저용 UUID v4
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const hex = Array.from(b, (n) => n.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function readSource(): Visit["source"] {
  const q = new URLSearchParams(window.location.search);
  const has = (...keys: string[]) => keys.some((k) => q.has(k));
  let referrer: string | undefined;
  try {
    // 검색어 같은 주소 뒷부분은 남기지 않는다.
    referrer = document.referrer ? `${new URL(document.referrer).origin}/` : undefined;
  } catch {
    referrer = undefined;
  }
  return {
    utmSource: q.get("utm_source") ?? undefined,
    utmMedium: q.get("utm_medium") ?? undefined,
    utmCampaign: q.get("utm_campaign") ?? undefined,
    utmContent: q.get("utm_content") ?? undefined,
    clickId: has("gclid", "gbraid", "wbraid")
      ? "google"
      : has("n_media", "n_query", "n_ad", "n_keyword")
        ? "naver"
        : has("fbclid")
          ? "meta"
          : undefined,
    referrer,
  };
}

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(visit));
  } catch {
    // 저장소를 못 쓰면 이 탭이 열려 있는 동안만 메모리에 둔다.
  }
}

function getVisit(): Visit | null {
  if (!HOSTS.includes(window.location.hostname) || isLoggedIn()) return null;
  const now = Date.now();
  if (!visit) {
    try {
      visit = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as Visit | null;
    } catch {
      visit = null;
    }
  }
  if (!visit?.id || now - visit.startedAt > VISIT_MS) {
    visit = { id: newId(), startedAt: now, lastAt: now, visitCount: 1, seconds: 0, source: readSource() };
  } else if (now - visit.lastAt > REVISIT_MS) {
    visit.visitCount += 1;
  }
  visit.lastAt = now;
  save();
  return visit;
}

/** 쌓인 기록을 바로 보낸다. 페이지를 떠나는 중에도 전송되도록 keepalive 를 쓴다. */
export function flushTrack() {
  if (timer) clearTimeout(timer);
  timer = null;
  if (!visit) return;
  save();
  const events = [...pending.values()];
  pending.clear();
  const { id, seconds, loadMs, visitCount, source, landing, signupForm } = visit;
  for (let i = 0; i === 0 || i < events.length; i += BATCH) {
    const batch = events.slice(i, i + BATCH);
    fetch(`${API_BASE}/onchurch/landing/track`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ visitId: id, seconds, loadMs, visitCount, source, landing, signupForm, events: batch }),
      keepalive: true,
    }).catch(() => {
      // 연결이 끊겼으면 다음 전송 때 다시 보낸다(서버가 중복을 합친다).
      for (const e of batch) if (!pending.has(`${e.name}|${e.key}`)) pending.set(`${e.name}|${e.key}`, e);
    });
  }
}

export function track(event: TrackEvent) {
  if (!getVisit()) return;
  pending.set(`${event.name}|${event.key}`, event);
  timer ??= setTimeout(flushTrack, 1000);
}

/** 랜딩을 봤다고 기록한다. 방문 중에 랜딩이 바뀌어도 처음 본 버전을 유지한다. 기록 대상이 아니면 false. */
export function startLanding(landing: LandingInfo): boolean {
  const v = getVisit();
  if (!v) return false;
  v.landing ??= landing;
  timer ??= setTimeout(flushTrack, 1000);
  return true;
}

/** 랜딩에서 실제로 본 시간을 1초 더하고 누적값을 돌려준다. */
export function addLandingSecond(): number {
  if (!visit) return 0;
  visit.lastAt = Date.now();
  visit.seconds += 1;
  return visit.seconds;
}

export function setLandingLoadMs(ms: number) {
  if (visit) visit.loadMs ??= Math.round(ms);
}

/** 가입 버튼을 누른 순간을 남긴다. 곧이어 가입 화면이 뜨면 어떤 버튼으로 왔는지 알 수 있다. */
export function markSignupClick(entry: SignupEntry) {
  const v = getVisit();
  if (!v) return;
  v.signupClick = { ...entry, at: Date.now() };
  save();
}

function readSignupEntry(v: Visit): SignupEntry {
  const ref = new URLSearchParams(window.location.search).get("ref");
  if (ref === "demo") return { key: "demo", label: "무료체험 시작하기", section: "예시 교회 홈페이지" };
  if (ref === "login") return { key: "login", label: "우리 교회 홈페이지 신청하기", section: "로그인 화면" };
  const click = v.signupClick;
  if (click && Date.now() - click.at < ENTRY_CLICK_MS) {
    return { key: click.key, label: click.label, section: click.section };
  }
  return v.landing
    ? { key: "unknown", label: "랜딩을 본 뒤 들어옴 (누른 버튼 기록 없음)" }
    : { key: "direct", label: "가입 화면으로 바로 들어옴" };
}

function queueSignupVisit({ key, label, section, seconds }: NonNullable<Visit["signup"]>) {
  pending.set(`signup_visit|${key}`, { name: "signup_visit", key, label, section, seconds });
}

/** 가입 화면을 봤다고 바로 보낸다. 다시 들어와도 처음 들어온 경로를 유지한다. 기록 대상이 아니면 false. */
export function startSignup(form: SignupFormInfo): boolean {
  const v = getVisit();
  if (!v) return false;
  v.signup ??= { ...readSignupEntry(v), seconds: 0 };
  v.signupForm ??= form;
  queueSignupVisit(v.signup);
  // 1초 안에 나가도 남도록 기다리지 않는다.
  flushTrack();
  return true;
}

/** 랜딩 버전과 같은 방식의 짧은 해시 */
export function shortHash(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

/** 가입 화면에서 실제로 본 시간을 1초 더하고 누적값을 돌려준다. 다음 전송 때 함께 보낸다. */
export function addSignupSecond(): number {
  // 가입을 마치면 로그인되므로 그 뒤는 세지 않는다.
  if (!visit?.signup || isLoggedIn()) return 0;
  visit.lastAt = Date.now();
  visit.signup.seconds += 1;
  queueSignupVisit(visit.signup);
  return visit.signup.seconds;
}
