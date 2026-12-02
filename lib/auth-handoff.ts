import {
  clearTokens,
  getRefreshToken,
  isConsoleAccount,
  isLoggedIn,
  isLoggedInForChurch,
  onchurchAuth,
  onchurchChurch,
  refreshTokens,
  saveLogin,
} from "@/lib/api-client";
import { HANDOFF_PATH, HANDOFF_ROOT_HOST } from "@/lib/auth-handoff-hosts";
import { isServiceHost } from "@/lib/host";
import { safePath } from "@/lib/safe-path";

// 관리자 페이지(everychurch.co.kr)와 교회 자체 도메인은 쿠키를 함께 쓸 수 없어 로그인을 따로 이어 준다.
//
//   1. start    (도착 사이트) 비밀값을 만들어 이 탭에만 두고, 그 해시만 들고 출발 사이트로 간다
//   2. issue    (출발 사이트) 방금 링크를 누른 로그인 사용자면 서버에서 일회용 코드를 받아 도착 사이트로 돌려보낸다
//   3. callback (도착 사이트) 이 탭의 비밀값과 코드를 서버에 보내 로그인한다
//
// 비밀값은 주소에 넣지 않으므로 코드만 훔치거나 남에게 심어서는 로그인할 수 없다.
// 관리자 페이지로 넘길 때(교회 → 관리자)는 링크를 누른 기록(markHandoff)이 있어야 한다 — 페이지를 여는 것만으로 관리자 로그인이 넘어가지 않는다.
// 교회 홈페이지로 넘길 때(관리자 → 교회)는 기록 없이도 넘긴다. 서브도메인 시절처럼 관리자 페이지에 로그인돼 있으면 홈페이지도 로그인돼 보이게 하기 위해서다.
// 이때도 서버가 그 교회 소속 계정을, 그 교회에 등록된 도메인으로만 넘기고, 비밀값은 로그인을 시작한 탭에만 있다.
// 도착 사이트에 다른 계정이 로그인돼 있어도 링크를 누른 계정으로 바꾼다. 그대로 두면 다른 교회의 관리자 페이지가 열린다.
// 실패했을 때 도착 사이트에 로그인이 남아 있으면, 그 교회의 관리자 계정인지 확인되는 경우(관리자 페이지)에만 열고 아니면 로그인 화면으로 보낸다.
//
// 로그아웃도 같은 페이지로 이어 준다(mode=logout, lib/logout.ts). 먼저 로그아웃한 쪽에서 받은 확인값으로
// 이쪽에 남은 같은 계정의 세션을 끝낸다. 다른 계정이면 서버가 거절하므로 링크로 남을 로그아웃시킬 수 없다.

// "onchurch." 로 시작하면 다른 탭의 로그인 감지(storage 이벤트)가 깨어나므로 다른 접두사를 쓴다.
const INTENT_KEY = "oc-handoff-intent";
const PENDING_PREFIX = "oc-handoff:";
const INTENT_MS = 30_000;
const TOKEN_43 = /^[A-Za-z0-9_-]{43}$/;

/** kind: 지금 이 사이트. peer: 상대 사이트 주소 — 주소창 값이 아니라 서버가 등록된 도메인에서 찾은 것 */
export type HandoffSite = { kind: "root" | "church"; slug: string; peer: string };

/** 관리자 페이지에서 교회 홈페이지로 갈 때의 주소. 로그인을 이어 줄 필요가 없으면 null. */
export function handoffToChurchUrl(customDomain: string | null): string | null {
  if (!customDomain || typeof window === "undefined" || window.location.hostname !== HANDOFF_ROOT_HOST) return null;
  return `https://${customDomain}${HANDOFF_PATH}?${new URLSearchParams({ mode: "start", next: "/" })}`;
}

/** 교회 자체 도메인에서 관리자 페이지로 갈 때의 주소. 로그인을 이어 줄 필요가 없으면 null. */
export function handoffToAdminUrl(slug: string): string | null {
  if (typeof window === "undefined" || isServiceHost(window.location.hostname)) return null;
  return `https://${HANDOFF_ROOT_HOST}${HANDOFF_PATH}?${new URLSearchParams({ mode: "start", church: slug, next: "/admin" })}`;
}

// 앱 안에서는 다른 도메인이 기기 브라우저로 열린다 — 앱에는 그 브라우저의 로그인이 없다.
function inApp(): boolean {
  return typeof window !== "undefined" && !!window.ReactNativeWebView;
}

/** 관리자 페이지에서 로그인한 직후, 교회 자체 도메인에도 로그인한 뒤 관리자 페이지로 돌아오는 주소. 필요 없으면 null. */
export function syncChurchLoginUrl(customDomain: string | null | undefined, back: string): string | null {
  if (!customDomain || inApp() || typeof window === "undefined" || window.location.hostname !== HANDOFF_ROOT_HOST) return null;
  const backUrl = new URL(back, window.location.origin).href;
  return `https://${customDomain}${HANDOFF_PATH}?${new URLSearchParams({ mode: "start", next: backUrl, fail: backUrl })}`;
}

/** 교회 자체 도메인에서 관리자 계정으로 로그인한 직후, 관리자 페이지에도 로그인한 뒤 돌아오는 주소. 필요 없으면 null. */
export function syncAdminLoginUrl(slug: string, back: string): string | null {
  if (inApp() || typeof window === "undefined" || isServiceHost(window.location.hostname) || !isConsoleAccount()) return null;
  const backUrl = new URL(back, window.location.origin).href;
  markHandoff(slug);
  return `https://${HANDOFF_ROOT_HOST}${HANDOFF_PATH}?${new URLSearchParams({ mode: "start", church: slug, next: backUrl, fail: backUrl })}`;
}

const CHECK_KEY = "oc-handoff-check";
const CHECK_MS = 60_000;

/**
 * 교회 자체 도메인의 로그인 화면을 열었을 때, 관리자 페이지에 이 교회 계정이 로그인돼 있으면 그 로그인을 받아 next 로 가는 주소.
 * 확인할 필요가 없거나 방금 확인했으면 null — 실패하면 로그인 화면으로 돌아오므로 반복되지 않게 한다.
 */
export function adminLoginCheckUrl(slug: string, next: string): string | null {
  if (inApp() || typeof window === "undefined" || isServiceHost(window.location.hostname) || isLoggedInForChurch(slug)) return null;
  try {
    const last = Number(sessionStorage.getItem(CHECK_KEY));
    if (last && Date.now() - last < CHECK_MS) return null;
    sessionStorage.setItem(CHECK_KEY, String(Date.now()));
  } catch {
    return null;
  }
  const fail = `/login?${new URLSearchParams({ next, sso: "0" })}`;
  return `${HANDOFF_PATH}?${new URLSearchParams({ mode: "start", next, fail })}`;
}

/** 관리자 페이지에서 로그아웃할 때 교회 자체 도메인에 남은 로그인도 끝내는 주소. 필요 없으면 null. */
export function logoutChurchUrl(customDomain: string | null): string | null {
  if (!customDomain || typeof window === "undefined" || window.location.hostname !== HANDOFF_ROOT_HOST) return null;
  return `https://${customDomain}${HANDOFF_PATH}?${new URLSearchParams({ mode: "logout", next: "/login" })}`;
}

/** 교회 자체 도메인에서 로그아웃할 때 관리자 페이지에 남은 로그인도 끝내는 주소. 관리자 계정이 아니면 null. 로그아웃 전에 부른다. */
export function logoutAdminUrl(slug: string, next: string): string | null {
  if (typeof window === "undefined" || isServiceHost(window.location.hostname) || !isConsoleAccount()) return null;
  return `https://${HANDOFF_ROOT_HOST}${HANDOFF_PATH}?${new URLSearchParams({ mode: "logout", church: slug, next })}`;
}

/** 상대 사이트로 가는 링크를 직접 눌렀다는 기록. 링크의 onClick·onMouseDown 에서 부른다(가운데·오른쪽 버튼으로 새 탭에 열 때도 남도록). */
export function markHandoff(slug: string) {
  try {
    localStorage.setItem(INTENT_KEY, JSON.stringify({ slug, at: Date.now() }));
  } catch {
    // 저장소를 못 쓰면 로그인은 이어지지 않고 이동만 한다.
  }
}

function takeIntent(slug: string): boolean {
  try {
    const raw = localStorage.getItem(INTENT_KEY);
    localStorage.removeItem(INTENT_KEY);
    const intent = JSON.parse(raw ?? "null") as { slug: string; at: number } | null;
    if (!intent || intent.slug !== slug) return false;
    const age = Date.now() - intent.at;
    return age >= 0 && age < INTENT_MS;
  } catch {
    return false;
  }
}

function base64url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function randomToken(): string {
  return base64url(crypto.getRandomValues(new Uint8Array(32)));
}

async function challengeOf(verifier: string): Promise<string> {
  return base64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
}

export function handoffHome(site: HandoffSite): string {
  return site.kind === "root" ? "/admin" : "/";
}

/** 도착 사이트의 로그인 화면 */
export function handoffLogin(site: HandoffSite, next?: string): string {
  return site.kind === "church" && next ? `/login?${new URLSearchParams({ next })}` : "/login";
}

// 로그인을 이어 주지 못했을 때 갈 곳. 로그인이 없으면 남의 계정이 보일 일이 없으므로 원래 가려던 곳으로 간다.
// 관리자 페이지에 이미 그 교회의 관리자 계정이 로그인돼 있으면 그대로 연다 — 다시 로그인해도 같은 화면이 반복되지 않게.
async function fallback(site: HandoffSite, next = handoffHome(site)): Promise<string> {
  if (!isLoggedIn()) return next;
  if (site.kind === "root") {
    const mine = await onchurchChurch.getMine().catch(() => null);
    if (mine?.church?.slug === site.slug && (mine.churchRole === "owner" || mine.churchRole === "admin")) return next;
  }
  return isLoggedIn() ? handoffLogin(site, next) : next;
}

// 만료된 로그인을 '로그인됨'으로 보지 않도록 먼저 갱신해 본다(무효면 여기서 지워진다).
async function signedIn(site: HandoffSite): Promise<boolean> {
  const check = () => (site.kind === "root" ? isLoggedIn() : isLoggedInForChurch(site.slug));
  if (!check()) return false;
  await refreshTokens();
  return check();
}

// 돌아갈 곳은 이 사이트의 경로나, 상대 사이트(등록된 도메인)의 주소만 허용한다.
function target(site: HandoffSite, raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  if (raw.startsWith(`${site.peer}/`)) return safePath(raw.slice(site.peer.length)) ? raw : null;
  return safePath(raw);
}

function peerUrl(site: HandoffSite, params: Record<string, string>): string {
  return `${site.peer}${HANDOFF_PATH}?${new URLSearchParams({ ...params, church: site.slug })}`;
}

// fail: 로그인을 받지 못했을 때 갈 곳(없으면 fallback 규칙을 따른다)
async function start(site: HandoffSite, query: URLSearchParams): Promise<string> {
  const next = target(site, query.get("next")) ?? handoffHome(site);
  const fail = target(site, query.get("fail"));
  try {
    const verifier = randomToken();
    const state = randomToken();
    const challenge = await challengeOf(verifier);
    sessionStorage.setItem(PENDING_PREFIX + state, JSON.stringify({ verifier, next, fail }));
    return peerUrl(site, { mode: "issue", state, challenge });
  } catch {
    return fail ?? fallback(site, next);
  }
}

async function issue(site: HandoffSite, query: URLSearchParams): Promise<string> {
  const state = query.get("state") ?? "";
  const challenge = query.get("challenge") ?? "";
  if (!TOKEN_43.test(state) || !TOKEN_43.test(challenge)) return handoffHome(site);

  const back = peerUrl(site, { mode: "callback", state });
  // 관리자 페이지로 넘길 때만 링크를 누른 기록을 요구한다(맨 위 설명 참고). 기록은 어느 쪽이든 한 번 쓰면 지운다.
  const intended = takeIntent(site.slug);
  if ((site.kind === "church" && !intended) || !(await signedIn(site))) return back;
  const refreshToken = getRefreshToken();
  if (!refreshToken) return back;
  try {
    const { code } = await onchurchAuth.issueHandoff({
      churchSlug: site.slug,
      target: site.kind === "root" ? "church" : "admin",
      challenge,
      refreshToken,
    });
    // '#' 뒤는 서버 로그나 Referer 에 남지 않는다.
    return `${back}#code=${code}`;
  } catch {
    return back;
  }
}

async function callback(site: HandoffSite, query: URLSearchParams, hash: string): Promise<string> {
  let pending: { verifier: string; next: string; fail?: string | null } | null = null;
  try {
    const key = PENDING_PREFIX + (query.get("state") ?? "");
    pending = JSON.parse(sessionStorage.getItem(key) ?? "null");
    sessionStorage.removeItem(key);
  } catch {
    pending = null;
  }
  // 이 탭에서 시작한 요청이 아니면 코드를 쓰지 않는다(남의 계정으로 로그인시키는 링크 방지).
  if (!pending) return fallback(site);

  const next = target(site, pending.next) ?? handoffHome(site);
  const fail = target(site, pending.fail);
  const code = new URLSearchParams(hash.replace(/^#/, "")).get("code") ?? "";
  if (!TOKEN_43.test(code)) return fail ?? fallback(site, next);
  try {
    // 남아 있던 예전 토큰의 갱신(AuthBootstrap)이 늦게 끝나 새 로그인을 덮어쓰거나 지우지 않게 먼저 끝낸다.
    await refreshTokens();
    const tokens = await onchurchAuth.redeemHandoff({ code, verifier: pending.verifier });
    saveLogin(tokens, site.slug);
    return next;
  } catch {
    return fail ?? fallback(site, next);
  }
}

// 상대 도메인에서 먼저 로그아웃했다. 이쪽에 남은 같은 계정의 세션을 끝내고 상대 도메인으로 돌아간다.
async function logoutHere(site: HandoffSite, query: URLSearchParams, hash: string): Promise<string> {
  const back = `${site.peer}${safePath(query.get("next")) ?? "/"}`;
  const ticket = new URLSearchParams(hash.replace(/^#/, "")).get("ticket") ?? "";
  // 페이지를 열 때 시작된 토큰 갱신이 refresh 토큰을 바꿀 수 있어 끝난 뒤의 값으로 보낸다.
  await refreshTokens();
  const refreshToken = getRefreshToken();
  if (!TOKEN_43.test(ticket) || !refreshToken) return back;
  try {
    const { loggedOut } = await onchurchAuth.logoutPeer({ ticket, refreshToken });
    // 기다리는 사이 다른 계정으로 로그인했으면 지우지 않는다.
    if (loggedOut && getRefreshToken() === refreshToken) clearTokens();
  } catch {
    // 이쪽 로그인은 남지만, 먼저 로그아웃한 쪽으로는 돌아간다.
  }
  return back;
}

/** 현재 주소의 단계를 처리하고, 이어서 이동할 주소를 돌려준다. */
export async function runHandoff(site: HandoffSite): Promise<string> {
  const { search, hash, pathname } = window.location;
  const query = new URLSearchParams(search);
  if (hash) window.history.replaceState(null, "", `${pathname}${search}`);
  switch (query.get("mode")) {
    case "start":
      return start(site, query);
    case "issue":
      return issue(site, query);
    case "callback":
      return callback(site, query, hash);
    case "logout":
      return logoutHere(site, query, hash);
    default:
      return fallback(site);
  }
}
