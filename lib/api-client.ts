import type { Lang } from "@/lib/i18n";
import type { HomeCustomLink } from "@/lib/quick-links";
import type { SiteDesign } from "@/lib/site-design";

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "https://api-artinfokorea.com";

export type AuthTokens = {
  accessToken: string;
  accessTokenExpiresIn: string;
  refreshToken: string;
  refreshTokenExpiresIn: string;
};

export type Church = {
  id: number;
  slug: string;
  name: string;
  eng: string | null;
  tagline: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  representative: string | null;
  businessNo: string | null;
  logoUrl: string | null;
  youtubeUrl: string | null;
  instagramUrl: string | null;
  naverVerification: string | null;
  googleVerification: string | null;
  liveUrl: string | null;
  isLive: boolean;
  liveStartedAt: string | null;
  enabledPages: string[];
  homeSectionOrder: string[];
  aboutTabOrder?: string[];
  homeQuickLinks: string[];
  homeCustomLink: HomeCustomLink | null;
  siteLang: Lang;
  // 공개 홈페이지 템플릿 ID (미지정 시 'default'). 변경은 마스터 전용이고 관리자에서는 읽기만 —
  // 템플릿마다 홈 섹션 구성이 달라서 '홈화면 순서' 편집에 필요하다.
  siteTemplate: string;
  // 디자인 설정(섹션별 기본/모던 + 메인·포인트 색). null 이면 미설정. 관리자 '디자인' 화면에서 updateSiteDesign 으로 저장.
  siteDesign: SiteDesign | null;
  // 교회가 연결한 자체 도메인 대표 호스트. 미연결이면 null. 변경은 마스터 전용이고 관리자에서는 읽기만.
  customDomain: string | null;
  isPublished: boolean;
  // 최초 사이트 오픈(첫 공개) 시각. 한 번이라도 오픈하면 채워지고 OFF해도 유지 — 온보딩 완료 판단에 사용.
  firstPublishedAt: string | null;
};

export type Subscription = {
  isActive: boolean;
  isFreeTrial: boolean;
  freeTrialUntil: string | null;
  paidUntil: string | null;
};

export type UpsertChurchInput = {
  slug: string;
  name: string;
  eng?: string | null;
  tagline?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  representative?: string | null;
  businessNo?: string | null;
  logoUrl?: string | null;
  youtubeUrl?: string | null;
  instagramUrl?: string | null;
  liveUrl?: string | null;
  isLive?: boolean;
  enabledPages: string[];
  homeSectionOrder?: string[];
  // 보낼 때만 저장되고, 빼면 서버의 기존 순서가 유지된다.
  aboutTabOrder?: string[];
  homeQuickLinks?: string[];
  homeCustomLink?: HomeCustomLink | null;
  siteLang?: Lang;
};

export class ApiError extends Error {
  code: string;
  status: number;

  constructor(message: string, code: string, status: number) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

type CommonResponse<T> = {
  code: string;
  message: string | null;
  item: T | null;
};

type RequestOpts = RequestInit & { auth?: boolean };

const TOKEN_KEYS = {
  accessToken: "onchurch.accessToken",
  accessTokenExpiresIn: "onchurch.accessTokenExpiresIn",
  refreshToken: "onchurch.refreshToken",
  refreshTokenExpiresIn: "onchurch.refreshTokenExpiresIn",
} as const;

// 이 세션이 어느 교회 사이트에서 로그인했는지(성도 로그인 스코프). "admin"이면 관리 콘솔(루트) 로그인.
const SESSION_CHURCH_KEY = "onchurch.sessionChurch";

const COOKIE_ROOTS = ["everychurch.co.kr", "onchurch.kr"];

function getCookieDomain(): string | null {
  if (typeof window === "undefined") return null;
  const host = window.location.host.split(":")[0];
  if (!host) return null;
  if (host === "localhost" || host === "127.0.0.1") return null;
  for (const root of COOKIE_ROOTS) {
    if (host === root || host.endsWith(`.${root}`)) return `.${root}`;
  }
  return null;
}

function setCookie(name: string, value: string, maxAgeSec = 60 * 60 * 24 * 30) {
  if (typeof document === "undefined") return;
  const domain = getCookieDomain();
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    "Path=/",
    `Max-Age=${maxAgeSec}`,
    "SameSite=Lax",
  ];
  if (window.location.protocol === "https:") parts.push("Secure");
  if (domain) {
    parts.push(`Domain=${domain}`);
    // 같은 이름의 호스트 전용 쿠키가 남아 있으면 브라우저가 그 값을 먼저 읽게 해 새 값이 가려진다.
    document.cookie = `${name}=; Path=/; Max-Age=0; SameSite=Lax`;
  }
  document.cookie = parts.join("; ");
}

function deleteCookie(name: string) {
  if (typeof document === "undefined") return;
  const domain = getCookieDomain();
  const parts = [`${name}=`, "Path=/", "Max-Age=0", "SameSite=Lax"];
  if (domain) parts.push(`Domain=${domain}`);
  document.cookie = parts.join("; ");
  document.cookie = `${name}=; Path=/; Max-Age=0; SameSite=Lax`;
}

function getCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const target = `${name}=`;
  for (const raw of document.cookie.split(";")) {
    const trimmed = raw.trim();
    if (trimmed.startsWith(target)) {
      return decodeURIComponent(trimmed.slice(target.length));
    }
  }
  return null;
}

export const AUTH_CHANGE_EVENT = "onchurch-auth-change";

function emitAuthChange() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(AUTH_CHANGE_EVENT));
}

export function saveTokens(tokens: AuthTokens) {
  if (typeof window === "undefined") return;
  setCookie(TOKEN_KEYS.accessToken, tokens.accessToken);
  setCookie(TOKEN_KEYS.accessTokenExpiresIn, tokens.accessTokenExpiresIn);
  setCookie(TOKEN_KEYS.refreshToken, tokens.refreshToken);
  setCookie(TOKEN_KEYS.refreshTokenExpiresIn, tokens.refreshTokenExpiresIn);
  Object.values(TOKEN_KEYS).forEach((k) => localStorage.removeItem(k));
  emitAuthChange();
}

export function clearTokens() {
  if (typeof window === "undefined") return;
  Object.values(TOKEN_KEYS).forEach((k) => {
    deleteCookie(k);
    localStorage.removeItem(k);
  });
  deleteCookie(SESSION_CHURCH_KEY);
  localStorage.removeItem(SESSION_CHURCH_KEY);
  localStorage.removeItem(IMPERSONATION_KEY);
  emitAuthChange();
}

// 마스터가 교회 관리자 페이지에 대표 계정으로 들어갔을 때, 돌아올 마스터 로그인과 교회 이름을 둔다.
const IMPERSONATION_KEY = "onchurch.impersonation";
type Impersonation = { churchName: string; master: AuthTokens };

/** 지금 로그인(마스터)을 맡겨 두고 교회 대표 계정으로 바꾼다. 마스터 세션은 끝내지 않는다. */
export function startImpersonation(tokens: AuthTokens, churchName: string) {
  if (typeof window === "undefined") return;
  const read = (k: string) => getCookie(k) ?? localStorage.getItem(k) ?? "";
  const master: AuthTokens = {
    accessToken: read(TOKEN_KEYS.accessToken),
    accessTokenExpiresIn: read(TOKEN_KEYS.accessTokenExpiresIn),
    refreshToken: read(TOKEN_KEYS.refreshToken),
    refreshTokenExpiresIn: read(TOKEN_KEYS.refreshTokenExpiresIn),
  };
  deleteCookie(SESSION_CHURCH_KEY);
  localStorage.removeItem(SESSION_CHURCH_KEY);
  saveTokens(tokens);
  localStorage.setItem(IMPERSONATION_KEY, JSON.stringify({ churchName, master } satisfies Impersonation));
}

/** 마스터로 들어온 교회 이름. 아니면 null */
export function getImpersonatedChurch(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(IMPERSONATION_KEY);
    return raw ? (JSON.parse(raw) as Impersonation).churchName : null;
  } catch {
    return null;
  }
}

/** 교회 대표 계정 세션을 끝내고 맡겨 둔 마스터 로그인으로 돌아간다. 돌아갈 로그인이 없으면 false */
export function endImpersonation(): boolean {
  if (typeof window === "undefined") return false;
  let saved: Impersonation | null = null;
  try {
    saved = JSON.parse(localStorage.getItem(IMPERSONATION_KEY) ?? "null") as Impersonation | null;
  } catch {}
  const current = getRefreshToken();
  if (current) void onchurchAuth.logout(current).catch(() => {});
  localStorage.removeItem(IMPERSONATION_KEY);
  if (!saved?.master.refreshToken) {
    clearTokens();
    return false;
  }
  saveTokens(saved.master);
  return true;
}

/** 새로 로그인했을 때. 이전 로그인이 남긴 교회 표시를 지우고 저장한다(교회 사이트 로그인이면 그 교회로 표시). */
export function saveLogin(tokens: AuthTokens, churchSlug?: string) {
  if (typeof window === "undefined") return;
  // 덮어쓰는 이전 세션은 쓸 곳이 없으니 서버에서도 끝낸다(실패해도 새 로그인에는 영향 없음).
  const previous = getRefreshToken();
  if (previous && previous !== tokens.refreshToken) void onchurchAuth.logout(previous).catch(() => {});
  deleteCookie(SESSION_CHURCH_KEY);
  localStorage.removeItem(SESSION_CHURCH_KEY);
  saveTokens(tokens);
  if (churchSlug) saveSessionChurch(churchSlug);
}

// 로그인한 교회 slug를 세션에 기록한다. (관리 콘솔 로그인은 "admin")
export function saveSessionChurch(slug: string) {
  if (typeof window === "undefined") return;
  setCookie(SESSION_CHURCH_KEY, slug);
  localStorage.removeItem(SESSION_CHURCH_KEY);
  emitAuthChange();
}

export function getSessionChurch(): string | null {
  if (typeof window === "undefined") return null;
  return getCookie(SESSION_CHURCH_KEY) ?? localStorage.getItem(SESSION_CHURCH_KEY);
}

// 현재 교회 사이트에 대해 로그인된 상태인가?
// 토큰이 있고, 세션이 이 교회(slug)에서 로그인된 경우에만 true.
export function isLoggedInForChurch(slug: string): boolean {
  return isLoggedIn() && getSessionChurch() === slug;
}

export function getAccessToken(): string | null {
  if (typeof window === "undefined") return null;
  return getCookie(TOKEN_KEYS.accessToken) ?? localStorage.getItem(TOKEN_KEYS.accessToken);
}

export function getRefreshToken(): string | null {
  if (typeof window === "undefined") return null;
  return getCookie(TOKEN_KEYS.refreshToken) ?? localStorage.getItem(TOKEN_KEYS.refreshToken);
}

export function isLoggedIn(): boolean {
  return !!getAccessToken();
}

function decodeTokenPayload(): Record<string, unknown> | null {
  const token = getAccessToken();
  if (!token) return null;
  try {
    const part = token.split(".")[1];
    if (!part) return null;
    const json = atob(part.replace(/-/g, "+").replace(/_/g, "/"));
    return JSON.parse(json) as Record<string, unknown>;
  } catch {
    return null;
  }
}

/** 관리자 페이지에 들어갈 수 있는 계정인가(토큰 기준). 서버 권한 검사를 대신하지 않고, 화면 흐름을 고를 때만 쓴다. */
export function isConsoleAccount(): boolean {
  const role = decodeTokenPayload()?.role;
  return role === "owner" || role === "admin" || role === "master";
}

// 액세스 토큰(JWT) 페이로드에서 현재 로그인 사용자 id를 추출한다. (본인 글 판별용)
export function getCurrentUserId(): number | null {
  const payload = decodeTokenPayload();
  if (!payload) return null;
  const cand = payload.id ?? payload.sub ?? payload.userId;
  const n = Number(cand);
  return Number.isFinite(n) ? n : null;
}

// 토큰 페이로드에서 사용자 이름을 추출한다. (없으면 null)
export function getCurrentUserName(): string | null {
  const payload = decodeTokenPayload();
  if (!payload) return null;
  const name = payload.name;
  return typeof name === "string" && name.trim() ? name : null;
}

// 쿠키는 모든 탭이 함께 쓰므로 다른 탭에서 로그인하면 이 탭의 요청도 새 계정으로 나간다.
// 관리자 페이지는 열 때의 계정을 고정해, 예전 탭의 내용이 다른 교회에 저장되지 않게 한다(components/shell/account-guard.tsx).
export const ACCOUNT_CHANGED_EVENT = "onchurch-account-changed";
let pinnedUserId: number | null = null;

/** 지금 계정으로 고정한다. 돌려받은 함수를 부르면 풀린다. */
export function pinAccount(): () => void {
  pinnedUserId = getCurrentUserId();
  return () => {
    pinnedUserId = null;
  };
}

// 로그아웃(null)은 계정이 바뀐 것으로 보지 않는다 — 기존 401 처리에 맡긴다.
function isOtherAccount(userId: number | null): boolean {
  const current = getCurrentUserId();
  return userId !== null && current !== null && current !== userId;
}

/** 이 화면을 연 뒤 로그아웃됐는가 */
export function isSignedOutSincePin(): boolean {
  return pinnedUserId !== null && getCurrentUserId() === null;
}

/** 고정한 계정과 지금 로그인된 계정이 다른가? */
export function isAccountChanged(): boolean {
  return isOtherAccount(pinnedUserId);
}

// 401 로 던지면 화면이 새 계정의 로그인까지 지우므로 409 를 쓴다.
function accountChangedError(): ApiError {
  window.dispatchEvent(new Event(ACCOUNT_CHANGED_EVENT));
  return new ApiError("다른 계정으로 로그인되어 요청을 처리하지 않았습니다. 새로고침한 뒤 다시 시도해주세요.", "ACCOUNT_CHANGED", 409);
}

async function rawRequest<T>(path: string, opts: RequestOpts, accessToken: string | null): Promise<{ ok: true; data: T } | { ok: false; status: number; code: string; message: string }> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...((opts.headers as Record<string, string>) ?? {}),
  };
  if (opts.auth && accessToken) {
    headers["Authorization"] = `Bearer ${accessToken}`;
  }

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, { ...opts, headers });
  } catch {
    return { ok: false, status: 0, code: "NETWORK_ERROR", message: "네트워크 오류가 발생했습니다." };
  }

  let body: CommonResponse<T> | { code?: string; message?: string | string[] } | null = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }

  if (!res.ok) {
    const code = body && "code" in body && body.code ? body.code : "ERROR";
    const rawMessage = body && "message" in body ? body.message : null;
    const message = Array.isArray(rawMessage) ? rawMessage.join("\n") : rawMessage ?? "요청 처리 중 오류가 발생했습니다.";
    return { ok: false, status: res.status, code, message };
  }

  return { ok: true, data: (body as CommonResponse<T>)?.item as T };
}

// 진행 중인 refresh 요청. 동시 호출(인라인 401 재시도 · 백그라운드 타이머 · 탭 포커스 · 다중 탭)을
// 하나로 합쳐, 리프레시 토큰 회전(rotation) 레이스로 세션이 풀리는 것을 막는다.
let refreshInFlight: Promise<AuthTokens | null> | null = null;

// 액세스 토큰을 갱신한다. 동시 호출은 single-flight로 합쳐진다.
// 진짜 인증 실패(401)일 때만 토큰을 지우고(=로그아웃), 네트워크 오류·5xx 등 일시적 실패는
// 토큰을 유지한 채 null만 반환한다(다음 시도에서 회복 가능).
export function refreshTokens(): Promise<AuthTokens | null> {
  if (refreshInFlight) return refreshInFlight;

  const accessToken = getAccessToken();
  const refreshToken = getRefreshToken();
  if (!accessToken || !refreshToken) return Promise.resolve(null);

  const p = (async () => {
    const result = await rawRequest<AuthTokens>(
      "/onchurch/auths/refresh",
      { method: "POST", body: JSON.stringify({ accessToken, refreshToken }) },
      null,
    );
    // 기다리는 사이 다른 탭에서 갱신·로그아웃·재로그인했으면, 예전 세션의 결과로 덮어쓰거나 지우지 않는다.
    // 같은 계정이 이미 새 토큰을 받아 두었으면 그 토큰을 쓴다.
    if (getRefreshToken() !== refreshToken) return currentTokens();
    if (result.ok) {
      saveTokens(result.data);
      return result.data;
    }
    // 401 = 리프레시 토큰이 실제로 무효 → 로그아웃. 그 외(status 0 네트워크, 5xx)는 세션 유지.
    if (result.status === 401) clearTokens();
    return null;
  })();

  refreshInFlight = p;
  void p.finally(() => {
    if (refreshInFlight === p) refreshInFlight = null;
  });
  return p;
}

function currentTokens(): AuthTokens | null {
  const accessToken = getAccessToken();
  const refreshToken = getRefreshToken();
  const exp = (k: string) => getCookie(k) ?? localStorage.getItem(k) ?? "";
  if (!accessToken || !refreshToken) return null;
  return {
    accessToken,
    refreshToken,
    accessTokenExpiresIn: exp(TOKEN_KEYS.accessTokenExpiresIn),
    refreshTokenExpiresIn: exp(TOKEN_KEYS.refreshTokenExpiresIn),
  };
}

// 액세스 토큰이 만료(임박 30초 포함)됐는지. 만료 정보가 없으면 false(그대로 시도 → 401 시 재시도 경로).
function isAccessTokenExpired(): boolean {
  if (typeof window === "undefined") return false;
  const raw = getCookie(TOKEN_KEYS.accessTokenExpiresIn) ?? localStorage.getItem(TOKEN_KEYS.accessTokenExpiresIn);
  if (!raw) return false;
  const t = new Date(raw).getTime();
  if (Number.isNaN(t)) return false;
  return t - Date.now() < 30 * 1000;
}

async function request<T>(path: string, opts: RequestOpts = {}): Promise<T> {
  const userId = opts.auth ? getCurrentUserId() : null;
  if (opts.auth && isAccountChanged()) throw accountChangedError();
  let accessToken = opts.auth ? getAccessToken() : null;
  // 선택 인증 API(공개 갤러리 등)는 만료된 토큰을 보내도 401 없이 익명 취급되므로,
  // 만료가 확인되면 요청 전에 미리 갱신한다. (갱신 실패 시 기존 토큰으로 그대로 시도)
  if (accessToken && isAccessTokenExpired()) {
    const refreshed = await refreshTokens();
    if (isOtherAccount(userId)) throw accountChangedError();
    if (refreshed) accessToken = refreshed.accessToken;
  }
  const result = await rawRequest<T>(path, opts, accessToken);

  if (result.ok) return result.data;

  // 401 + auth 요청이면 refresh 한 번 시도 (single-flight 공유)
  if (result.status === 401 && opts.auth) {
    const refreshed = await refreshTokens();
    // 처음 보낸 계정이 아니면 다시 보내지 않는다.
    if (isOtherAccount(userId)) throw accountChangedError();
    if (refreshed) {
      const retry = await rawRequest<T>(path, opts, refreshed.accessToken);
      if (retry.ok) return retry.data;
      throw new ApiError(retry.message, retry.code, retry.status);
    }
    // 네트워크·서버 오류로 갱신만 못 했으면 로그인은 살아 있다. 401 로 던지면 화면이 로그인을 지우고 로그인 화면으로 보낸다.
    if (getRefreshToken()) {
      throw new ApiError("로그인 상태를 확인하지 못했습니다. 잠시 후 다시 시도해주세요.", "AUTH_CHECK_FAILED", 503);
    }
  }

  throw new ApiError(result.message, result.code, result.status);
}

export type UploadedImage = {
  id: number;
  url: string;
  width: number;
  height: number;
  size: number;
  mimeType: string;
  originalFilename: string;
};

// 서버는 한 요청에 10장·장당 32MB 까지만 받는다(system.controller FilesInterceptor).
const UPLOAD_BATCH = 10;
const UPLOAD_MAX_BYTES = 32 * 1024 * 1024;

export async function uploadImages(files: File[]): Promise<UploadedImage[]> {
  if (!files.length) return [];
  const tooBig = files.find((f) => f.size > UPLOAD_MAX_BYTES);
  if (tooBig) throw new ApiError(`‘${tooBig.name}’ 파일이 32MB를 넘어 올릴 수 없습니다.`, "FILE_TOO_LARGE", 413);
  // 여러 장을 고르면 10장씩 나눠 차례로 올린다.
  const result: UploadedImage[] = [];
  for (let i = 0; i < files.length; i += UPLOAD_BATCH) {
    result.push(...(await uploadImageBatch(files.slice(i, i + UPLOAD_BATCH))));
  }
  return result;
}

async function uploadImageBatch(files: File[]): Promise<UploadedImage[]> {
  const accessToken = getAccessToken();
  const form = new FormData();
  form.append("target", "USER");
  files.forEach((f) => form.append("imageFiles", f));
  const headers: Record<string, string> = {};
  if (accessToken) headers["Authorization"] = `Bearer ${accessToken}`;
  const res = await fetch(`${API_BASE}/system/upload/images`, {
    method: "POST",
    headers,
    body: form,
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const code = body?.code ?? "ERROR";
    const rawMessage = body?.message;
    const message = Array.isArray(rawMessage) ? rawMessage.join("\n") : rawMessage ?? "이미지 업로드에 실패했습니다.";
    throw new ApiError(message, code, res.status);
  }
  return (body?.item?.images ?? []) as UploadedImage[];
}

export type UploadedFile = {
  url: string;
  name: string;
  size: number;
  mimeType: string;
};

// 이미지 외 일반 첨부파일 업로드(다운로드용). 원본 파일명·크기·MIME을 함께 반환한다.
export async function uploadFiles(files: File[]): Promise<UploadedFile[]> {
  if (!files.length) return [];
  const accessToken = getAccessToken();
  const form = new FormData();
  files.forEach((f) => form.append("files", f));
  const headers: Record<string, string> = {};
  if (accessToken) headers["Authorization"] = `Bearer ${accessToken}`;
  const res = await fetch(`${API_BASE}/system/upload/files`, {
    method: "POST",
    headers,
    body: form,
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const code = body?.code ?? "ERROR";
    const rawMessage = body?.message;
    const message = Array.isArray(rawMessage) ? rawMessage.join("\n") : rawMessage ?? "파일 업로드에 실패했습니다.";
    throw new ApiError(message, code, res.status);
  }
  return (body?.item?.files ?? []) as UploadedFile[];
}

// 페이지 내 인라인 재생용 영상 업로드(배너 등). 최대 200MB.
export async function uploadVideo(file: File): Promise<UploadedFile | null> {
  const accessToken = getAccessToken();
  const form = new FormData();
  form.append("videoFiles", file);
  const headers: Record<string, string> = {};
  if (accessToken) headers["Authorization"] = `Bearer ${accessToken}`;
  const res = await fetch(`${API_BASE}/system/upload/videos`, {
    method: "POST",
    headers,
    body: form,
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const code = body?.code ?? "ERROR";
    const rawMessage = body?.message;
    const message = Array.isArray(rawMessage) ? rawMessage.join("\n") : rawMessage ?? "영상 업로드에 실패했습니다.";
    throw new ApiError(message, code, res.status);
  }
  return ((body?.item?.files ?? []) as UploadedFile[])[0] ?? null;
}

export type FoundAccount = {
  loginId: string;
  name: string;
  createdAt: string;
};

export const onchurchAuth = {
  sendVerification: (phone: string) =>
    request<{ sent: boolean }>("/onchurch/auths/verifications/mobile", {
      method: "POST",
      body: JSON.stringify({ phone }),
    }),
  // 가입 링크를 문자로 보내 두기(비회원, 하루 한도). 인스타 앱에서 본 사람이 나중에 이어서 가입하도록.
  sendSignupLink: (phone: string) =>
    request<unknown>("/onchurch/landing/signup-link", { method: "POST", body: JSON.stringify({ phone }) }),
  verifyCode: (phone: string, code: string) =>
    request<{ verified: boolean }>("/onchurch/auths/verifications/mobile", {
      method: "PUT",
      body: JSON.stringify({ phone, code }),
    }),
  // 아이디 중복 확인 — available=true면 사용 가능.
  checkLoginId: (loginId: string) =>
    request<{ available: boolean }>("/onchurch/auths/check-id", {
      method: "POST",
      body: JSON.stringify({ loginId }),
    }),
  signup: (params: {
    userId: string;
    password: string;
    name: string;
    phone: string;
    marketingConsent?: boolean;
    churchSlug?: string | null;
    referralSource?: "naver" | "instagram" | "mail" | "etc" | "";
    referralSourceEtc?: string | null;
  }) =>
    request<AuthTokens>("/onchurch/auths/sign-up", {
      method: "POST",
      body: JSON.stringify(params),
    }),
  // 랜딩 위저드 통합 가입 — 교회 정보 입력 후 계정 자동 생성(아이디=서브도메인, 임시비밀번호는 문자 발송).
  signupWithChurch: (params: {
    slug: string;
    churchName: string;
    phone: string;
    churchPhone: string;
    email: string;
    address: string;
    pastorName: string;
    worshipName: string;
    worshipTime: string;
    agree: boolean;
    // 추천인 코드(선택). 유효하지 않으면 서버가 조용히 무시하고 가입은 그대로 진행된다.
    referralCode?: string | null;
  }) =>
    request<AuthTokens>("/onchurch/auths/sign-up-with-church", {
      method: "POST",
      body: JSON.stringify(params),
    }),
  login: (userId: string, password: string, churchSlug?: string | null) =>
    request<AuthTokens>("/onchurch/auths/login", {
      method: "POST",
      body: JSON.stringify({ userId, password, churchSlug: churchSlug ?? null }),
    }),
  // 아이디 찾기: 휴대폰 인증(sendVerification → verifyCode) 후 호출. 해당 연락처의 모든 아이디 반환.
  // churchSlug를 넘기면 그 교회 소속 계정만 조회한다(교회 홈페이지).
  findLoginIds: (phone: string, churchSlug?: string | null) =>
    request<{ accounts: FoundAccount[] }>("/onchurch/auths/find-id", {
      method: "POST",
      body: JSON.stringify({ phone, churchSlug: churchSlug ?? null }),
    }),
  // 비밀번호 재설정: 아이디+휴대폰 인증 후 호출. 새 비밀번호로 변경.
  // churchSlug를 넘기면 그 교회 소속 계정만 허용한다(교회 홈페이지).
  resetPassword: (loginId: string, phone: string, newPassword: string, churchSlug?: string | null) =>
    request<null>("/onchurch/auths/reset-password", {
      method: "PUT",
      body: JSON.stringify({ loginId, phone, newPassword, churchSlug: churchSlug ?? null }),
    }),
  // 관리자 페이지 ↔ 교회 자체 도메인 로그인 연결(lib/auth-handoff.ts). 코드는 60초 동안 한 번만 쓸 수 있다.
  issueHandoff: (input: { churchSlug: string; target: "church" | "admin"; challenge: string; refreshToken: string }) =>
    request<{ code: string }>("/onchurch/auths/handoffs", { method: "POST", auth: true, body: JSON.stringify(input) }),
  redeemHandoff: (input: { code: string; verifier: string }) =>
    request<AuthTokens>("/onchurch/auths/handoffs/redeem", { method: "POST", body: JSON.stringify(input) }),
  // 이 세션을 끝낸다. ticket 으로 다른 도메인에 남은 같은 계정도 로그아웃한다(lib/logout.ts). 페이지를 떠나도 끝까지 보낸다.
  logout: (refreshToken: string) =>
    request<{ ticket: string | null }>("/onchurch/auths/logout", { method: "POST", keepalive: true, body: JSON.stringify({ refreshToken }) }),
  logoutPeer: (input: { ticket: string; refreshToken: string }) =>
    request<{ loggedOut: boolean }>("/onchurch/auths/logout/peer", { method: "POST", body: JSON.stringify(input) }),
  refresh: (accessToken: string, refreshToken: string) =>
    request<AuthTokens>("/onchurch/auths/refresh", {
      method: "POST",
      body: JSON.stringify({ accessToken, refreshToken }),
    }),
};

export type UserProfile = {
  id: number;
  loginId: string;
  name: string;
  phone: string;
  role: string;
  churchName: string | null;
  // 위저드(임시비밀번호)로 생성된 계정 → 최초 로그인 시 비밀번호 변경 강제 여부.
  mustChangePassword: boolean;
};

export const onchurchUser = {
  getMe: () => request<UserProfile>("/onchurch/users/me", { method: "GET", auth: true }),
  updateProfile: (input: { name: string; phone: string }) =>
    request<UserProfile>("/onchurch/users/me", { method: "PUT", auth: true, body: JSON.stringify(input) }),
  changePassword: (input: { currentPassword: string; newPassword: string }) =>
    request<unknown>("/onchurch/users/me/password", { method: "PUT", auth: true, body: JSON.stringify(input) }),
  // 임시비밀번호 계정(mustChangePassword)의 최초 비밀번호 설정 — 현재 비밀번호 불필요.
  setInitialPassword: (input: { newPassword: string }) =>
    request<unknown>("/onchurch/users/me/initial-password", { method: "PUT", auth: true, body: JSON.stringify(input) }),
  // 회원 탈퇴 — 비밀번호를 확인한 뒤 계정과 개인정보를 파기한다.
  withdraw: (password: string) =>
    request<unknown>("/onchurch/auths/withdraw", { method: "POST", auth: true, body: JSON.stringify({ password }) }),
};

export type EmailRecipientStatus = "sent" | "failed" | "excluded";

export type EmailRecipientResult = {
  email: string;
  status: EmailRecipientStatus;
  reason: string | null;
};

// 대량 메일 발송 "접수" 응답 — 실제 발송은 큐 워커가 백그라운드로 처리한다.
export type EnqueueBulkEmailResult = {
  logId: number;
  total: number;
};

export type EmailLogStatus = "queued" | "processing" | "completed";

export type EmailLog = {
  id: number;
  senderId: number;
  senderName: string;
  subject: string;
  content: string;
  results: EmailRecipientResult[];
  total: number;
  sent: number;
  failed: number;
  excluded: number;
  status: EmailLogStatus;
  createdAt: string;
};

export const onchurchMaster = {
  sendBulkEmail: (input: { subject: string; content: string; recipients: string[] }) =>
    request<EnqueueBulkEmailResult>("/onchurch/master/emails", {
      method: "POST",
      auth: true,
      body: JSON.stringify(input),
    }),
  getEmailLog: (id: number) =>
    request<EmailLog>(`/onchurch/master/emails/${id}`, { method: "GET", auth: true }),
  listEmailLogs: (params: { keyword?: string; page: number; size: number }) => {
    const query = new URLSearchParams({ page: String(params.page), size: String(params.size) });
    if (params.keyword?.trim()) query.set("keyword", params.keyword.trim());
    return request<{ items: EmailLog[]; totalCount: number }>(`/onchurch/master/emails?${query.toString()}`, {
      method: "GET",
      auth: true,
    });
  },
  listEmailTemplates: () =>
    request<{ items: EmailTemplate[] }>("/onchurch/master/email-templates", { method: "GET", auth: true }),
  createEmailTemplate: (input: { name: string; subject: string; content: string }) =>
    request<EmailTemplate>("/onchurch/master/email-templates", {
      method: "POST",
      auth: true,
      body: JSON.stringify(input),
    }),
  deleteEmailTemplate: (id: number) =>
    request<unknown>(`/onchurch/master/email-templates/${id}`, { method: "DELETE", auth: true }),

  sendBulkSms: (input: { subject: string; content: string; recipients: string[] }) =>
    request<BulkSmsResult>("/onchurch/master/sms", {
      method: "POST",
      auth: true,
      body: JSON.stringify(input),
    }),
  listSmsLogs: (params: { keyword?: string; page: number; size: number }) => {
    const query = new URLSearchParams({ page: String(params.page), size: String(params.size) });
    if (params.keyword?.trim()) query.set("keyword", params.keyword.trim());
    return request<{ items: SmsLog[]; totalCount: number }>(`/onchurch/master/sms?${query.toString()}`, {
      method: "GET",
      auth: true,
    });
  },
  listSmsTemplates: () =>
    request<{ items: SmsTemplate[] }>("/onchurch/master/sms-templates", { method: "GET", auth: true }),
  createSmsTemplate: (input: { name: string; subject: string; content: string }) =>
    request<SmsTemplate>("/onchurch/master/sms-templates", {
      method: "POST",
      auth: true,
      body: JSON.stringify(input),
    }),
  deleteSmsTemplate: (id: number) =>
    request<unknown>(`/onchurch/master/sms-templates/${id}`, { method: "DELETE", auth: true }),

  // 알림톡: 템플릿은 제목 + CoolSMS 템플릿 ID 만 저장하고, 본문·변수·검수 상태는 서버가 CoolSMS 에서 조회해 준다.
  // recipientVariables: 번호별 변수 값(공통 값보다 우선). 키는 휴대폰 번호.
  sendBulkAlimtalk: (input: {
    templateId: number;
    variables: Record<string, string>;
    recipientVariables?: Record<string, Record<string, string>>;
    recipients: string[];
  }) =>
    request<BulkSmsResult>("/onchurch/master/alimtalk", {
      method: "POST",
      auth: true,
      body: JSON.stringify(input),
    }),
  listAlimtalkTemplates: () =>
    request<{ items: AlimtalkTemplate[] }>("/onchurch/master/alimtalk-templates", { method: "GET", auth: true }),
  createAlimtalkTemplate: (input: { title: string; templateId: string }) =>
    request<AlimtalkTemplate>("/onchurch/master/alimtalk-templates", {
      method: "POST",
      auth: true,
      body: JSON.stringify(input),
    }),
  deleteAlimtalkTemplate: (id: number) =>
    request<unknown>(`/onchurch/master/alimtalk-templates/${id}`, { method: "DELETE", auth: true }),

  listChurches: (params: { keyword?: string; publishedOnly: boolean; page: number; size: number }) => {
    const query = new URLSearchParams({ page: String(params.page), size: String(params.size) });
    if (params.keyword?.trim()) query.set("keyword", params.keyword.trim());
    query.set("publishedOnly", String(params.publishedOnly));
    return request<{ items: ChurchOverview[]; totalCount: number }>(`/onchurch/master/churches?${query.toString()}`, {
      method: "GET",
      auth: true,
    });
  },
  // paidUntil: "YYYY-MM-DD" 또는 null(해제). 응답으로 갱신된 만료일/활성여부 반환.
  updateChurchPaidUntil: (churchId: number, paidUntil: string | null) =>
    request<{ paidUntil: string | null; isPaidActive: boolean }>(`/onchurch/master/churches/${churchId}/paid-until`, {
      method: "PUT",
      auth: true,
      body: JSON.stringify({ paidUntil }),
    }),
  // 교회 네이버 사이트 인증 코드 설정. 빈 문자열/null이면 해제. 응답으로 정규화된 값 반환.
  updateChurchNaverVerification: (churchId: number, naverVerification: string | null) =>
    request<{ naverVerification: string | null }>(`/onchurch/master/churches/${churchId}/naver-verification`, {
      method: "PUT",
      auth: true,
      body: JSON.stringify({ naverVerification }),
    }),
  // 교회 구글 서치콘솔 인증 코드 설정. 빈 문자열/null이면 해제. 응답으로 정규화된 값 반환.
  updateChurchGoogleVerification: (churchId: number, googleVerification: string | null) =>
    request<{ googleVerification: string | null }>(`/onchurch/master/churches/${churchId}/google-verification`, {
      method: "PUT",
      auth: true,
      body: JSON.stringify({ googleVerification }),
    }),
  // 영업 대상 교회 DB
  searchSalesLeads: (filter: SalesLeadFilter) =>
    request<{ items: SalesLead[]; total: number; counts: Partial<Record<SalesLeadStatus, number>> }>("/onchurch/master/sales-leads/search", {
      method: "POST",
      auth: true,
      body: JSON.stringify(filter),
    }),
  importSalesLeads: (rows: Partial<Record<keyof SalesLeadInput, string | boolean | null>>[]) =>
    request<{ created: number; skipped: number; invalid: number }>("/onchurch/master/sales-leads/import", {
      method: "POST",
      auth: true,
      body: JSON.stringify({ rows }),
    }),
  createSalesLead: (input: SalesLeadInput) =>
    request<SalesLead>("/onchurch/master/sales-leads", { method: "POST", auth: true, body: JSON.stringify(input) }),
  updateSalesLead: (id: number, input: SalesLeadInput) =>
    request<SalesLead>(`/onchurch/master/sales-leads/${id}`, { method: "PUT", auth: true, body: JSON.stringify(input) }),
  deleteSalesLeads: (ids: number[]) =>
    request<{ deleted: number }>("/onchurch/master/sales-leads/delete", { method: "POST", auth: true, body: JSON.stringify({ ids }) }),
  // 다른(워드프레스) 교회 사이트 → 온교회 교회로 글 가져오기
  listWordpressCategories: (sourceUrl: string) =>
    request<{ categories: { id: number; name: string; count: number }[] }>("/onchurch/master/import/wordpress/categories", {
      method: "POST",
      auth: true,
      body: JSON.stringify({ sourceUrl }),
    }),
  fixImportedNoticeAttachments: (churchId: number, sourceUrl: string, offset: number, limit: number) =>
    request<{ updated: number; checked: number; total: number; nextOffset: number | null; errors: string[] }>(
      `/onchurch/master/import/churches/${churchId}/wordpress/attachments`,
      { method: "POST", auth: true, body: JSON.stringify({ sourceUrl, offset, limit }) },
    ),
  findBrokenSermons: (churchId: number, offset: number, limit: number) =>
    request<{ broken: BrokenSermon[]; checked: number; total: number; nextOffset: number | null }>(`/onchurch/master/import/churches/${churchId}/sermons/broken`, {
      method: "POST",
      auth: true,
      body: JSON.stringify({ offset, limit }),
    }),
  deleteSermonsAsMaster: (churchId: number, ids: number[]) =>
    request<{ deleted: number }>(`/onchurch/master/import/churches/${churchId}/sermons/delete`, {
      method: "POST",
      auth: true,
      body: JSON.stringify({ ids }),
    }),
  importWordpressPage: (churchId: number, input: WordpressImportInput) =>
    request<WordpressImportResult>(`/onchurch/master/import/churches/${churchId}/wordpress`, {
      method: "POST",
      auth: true,
      body: JSON.stringify(input),
    }),
  // 교회 마스터 메모 설정. 빈 문자열/null이면 삭제. 응답으로 정규화된 값 반환.
  updateChurchMasterMemo: (churchId: number, masterMemo: string | null) =>
    request<{ masterMemo: string | null }>(`/onchurch/master/churches/${churchId}/master-memo`, {
      method: "PUT",
      auth: true,
      body: JSON.stringify({ masterMemo }),
    }),
  // 교회 자체 도메인 연결/해제. 저장은 매핑일 뿐이고, 실제 접속에는 Vercel Domains 등록 + 교회 DNS 변경이 함께 필요하다.
  updateChurchCustomDomain: (churchId: number, customDomain: string | null) =>
    request<{ customDomain: string | null }>(`/onchurch/master/churches/${churchId}/custom-domain`, {
      method: "PUT",
      auth: true,
      body: JSON.stringify({ customDomain }),
    }),
  // 교회 공개 홈페이지 템플릿 설정. null이면 'default'로 초기화. 응답으로 정규화된 값 반환.
  updateChurchSiteTemplate: (churchId: number, siteTemplate: string | null) =>
    request<{ siteTemplate: string }>(`/onchurch/master/churches/${churchId}/site-template`, {
      method: "PUT",
      auth: true,
      body: JSON.stringify({ siteTemplate }),
    }),
  // 교회 운영 여부(공개/비공개) 설정. 마스터 오버라이드. 응답으로 갱신된 상태 반환.
  updateChurchPublished: (churchId: number, isPublished: boolean) =>
    request<{ isPublished: boolean }>(`/onchurch/master/churches/${churchId}/published`, {
      method: "PUT",
      auth: true,
      body: JSON.stringify({ isPublished }),
    }),
  // 고른 교회 관리자 페이지에 들어갈 그 교회 대표 계정 로그인(마스터 전용). startImpersonation 으로 저장한다.
  impersonateChurch: (churchId: number) =>
    request<AuthTokens>(`/onchurch/auths/impersonate/${churchId}`, { method: "POST", auth: true }),
  // 오너 이관 대상 후보 검색(마스터 제외). 검색어가 비면 빈 목록.
  searchUsers: (keyword: string) => {
    const query = new URLSearchParams();
    if (keyword.trim()) query.set("keyword", keyword.trim());
    return request<{ items: OwnerCandidate[] }>(`/onchurch/master/users?${query.toString()}`, {
      method: "GET",
      auth: true,
    });
  },
  // 교회 소유자를 지정한 사용자에게 이관. 기존 오너는 일반 멤버로 강등됨.
  transferChurchOwner: (churchId: number, userId: number) =>
    request<{ ownerId: number; ownerName: string; ownerPhone: string }>(`/onchurch/master/churches/${churchId}/owner`, {
      method: "PUT",
      auth: true,
      body: JSON.stringify({ userId }),
    }),

  createLedgerEntry: (input: { entryDate: string; type: LedgerType; amount: number; category: string; memo?: string }) =>
    request<LedgerEntry>("/onchurch/master/ledger", {
      method: "POST",
      auth: true,
      body: JSON.stringify(input),
    }),
  listLedger: (params: { month?: string; page: number; size: number }) => {
    const query = new URLSearchParams({ page: String(params.page), size: String(params.size) });
    if (params.month?.trim()) query.set("month", params.month.trim());
    return request<LedgerListResult>(`/onchurch/master/ledger?${query.toString()}`, { method: "GET", auth: true });
  },
  deleteLedgerEntry: (id: number) =>
    request<unknown>(`/onchurch/master/ledger/${id}`, { method: "DELETE", auth: true }),

  getDashboard: (month: string) => {
    const query = new URLSearchParams({ month });
    return request<MasterDashboard>(`/onchurch/master/dashboard?${query.toString()}`, { method: "GET", auth: true });
  },

  // 랜딩 전환 분석. 빈 조건은 전체를 뜻한다.
  getLandingStats: (params: LandingStatsParams) =>
    request<{ report: LandingStats }>(`/onchurch/master/landing-stats?${new URLSearchParams(params).toString()}`, {
      method: "GET",
      auth: true,
    }),

  // 온교회 앱(iOS·Android) 버전 관리 — 최소 버전보다 낮은 앱은 강제 업데이트, 최신 버전보다 낮으면 선택 안내.
  listAppVersions: () =>
    request<{ versions: MasterAppVersion[] }>("/onchurch/master/app-versions", { method: "GET", auth: true }),
  // 저장 후 전체 목록을 돌려준다. 빈 값(null)은 미설정.
  saveAppVersion: (
    platform: AppPlatform,
    input: { minVersion: string; latestVersion: string | null; message: string | null; storeUrl: string | null },
  ) =>
    request<{ versions: MasterAppVersion[] }>(`/onchurch/master/app-versions/${platform}`, {
      method: "PUT",
      auth: true,
      body: JSON.stringify(input),
    }),
};

export type AppPlatform = "ios" | "android";

export type MasterAppVersion = {
  platform: AppPlatform;
  minVersion: string;
  latestVersion: string | null;
  message: string | null;
  // 마스터가 등록한 스토어 주소 (미등록이면 null)
  storeUrl: string | null;
  // 앱에 실제로 내려가는 스토어 주소 (미등록 시 Android 는 기본 Play 주소, iOS 는 null)
  effectiveStoreUrl: string | null;
  updatedAt: string;
};

export type LandingStatsParams = { from: string; to: string; channel: string; environment: string; version: string };

export type LandingBreakdown = {
  dimension: string;
  value: string;
  visitors: number;
  bounced: number;
  clicked: number;
  started: number;
  completed: number;
};

export type LandingProgress = { key: string; label: string; visitors: number; stoppedHere: number };

export type LandingStats = {
  trackingSince: string | null;
  options: {
    channels: string[];
    environments: string[];
    versions: { version: string; headline: string; firstSeenAt: string }[];
  };
  summary: {
    visitors: number;
    clicked: number;
    started: number;
    completed: number;
    medianSeconds: number | null;
    medianLoadMs: number | null;
    medianSecondsToClick: number | null;
    medianSecondsToComplete: number | null;
  };
  direct: { visitors: number; completed: number };
  /** 가입 링크 문자 — 서버 배포 전 응답에는 없다 */
  signupLink?: { opened: number; sent: number; returned: number; returnedStarted: number; returnedCompleted: number; signedUpByPhone?: number };
  outcomes: { outcome: string; visitors: number }[];
  steps: LandingProgress[];
  fields: LandingProgress[];
  errors: { label: string; visitors: number; completed: number }[];
  // 가입 화면에 처음 들어온 경로·머문 시간. 이 기록을 시작한 뒤의 방문만 있다(서버 배포 전이면 없음).
  signup?: {
    measured: number;
    entries: {
      key: string;
      label: string;
      section: string | null;
      visitors: number;
      touched: number;
      completed: number;
      medianSeconds: number;
    }[];
    leftTimes: { bucket: string; visitors: number; touched: number }[];
  };
  sections: { version: string; visitors: number; items: (LandingProgress & { avgSeconds: number })[] } | null;
  clicks: { name: string; section: string | null; label: string; visitors: number; started?: number; completed: number }[];
  breakdowns: LandingBreakdown[];
  daily: { date: string; visitors: number; started: number; completed: number }[];
};

export type MasterDashboard = {
  month: string;
  overall: { paidChurchTotal: number; totalIncome: number; totalExpense: number };
  ledger: { totalIncome: number; totalExpense: number };
  funnel: { signups: number; createdChurch: number; paid: number };
  paidChurchInflow: { date: string; count: number }[];
  monthlyPaidChurches: { month: string; count: number }[];
};

export type LedgerType = "income" | "expense";

export type LedgerEntry = {
  id: number;
  entryDate: string;
  type: LedgerType;
  amount: number;
  category: string;
  memo: string | null;
  createdAt: string;
};

export type LedgerListResult = {
  items: LedgerEntry[];
  totalCount: number;
  totalIncome: number;
  totalExpense: number;
  balance: number;
};

export type SalesLeadStatus = "new" | "contacted" | "consulting" | "trial" | "joined" | "rejected";
export type SalesHomepageStatus = "unknown" | "none" | "blog" | "old" | "has";
export type SalesLead = {
  id: number;
  name: string;
  denomination: string | null;
  region: string | null;
  address: string | null;
  pastor: string | null;
  phone: string | null;
  email: string | null;
  homepageStatus: SalesHomepageStatus;
  homepageUrl: string | null;
  source: string | null;
  status: SalesLeadStatus;
  emailConsent: boolean;
  memo: string | null;
  lastContactedAt: string | null;
  createdAt: string;
  updatedAt: string;
};
export type SalesLeadInput = Omit<SalesLead, "id" | "lastContactedAt" | "createdAt" | "updatedAt">;
export type SalesLeadFilter = {
  keyword?: string | null;
  status?: SalesLeadStatus | null;
  homepage?: SalesHomepageStatus | "need" | null;
  contact?: "email" | "phone" | "any" | null;
  region?: string | null;
  denomination?: string | null;
  page: number;
  size: number;
};
export type BrokenSermon = { id: number; title: string; date: string | null; videoUrl: string | null; reason: "no-link" | "unavailable" };
export type WordpressImportTarget = "sermon" | "notice" | "gallery" | "community";
export type WordpressImportInput = {
  sourceUrl: string;
  mappings: { categoryId: number; name: string; target: WordpressImportTarget }[];
  pastorName: string | null;
  authorName: string;
  page: number;
  perPage: number;
};
export type WordpressImportResult = { imported: number; skipped: number; failed: number; totalPages: number; nextPage: number | null; errors: string[] };

export type ChurchOverview = {
  id: number;
  name: string;
  slug: string;
  address: string | null;
  isPublished: boolean;
  ownerName: string | null;
  ownerPhone: string | null;
  // 담임목사 이름(교회소개 > 담임목사). 미등록이면 null.
  pastorName: string | null;
  freeTrialStartAt: string | null;
  freeTrialUntil: string | null;
  paidUntil: string | null;
  isFreeTrialActive: boolean;
  isPaidActive: boolean;
  naverVerification: string | null;
  googleVerification: string | null;
  // 마스터 전용 메모. 없으면 null.
  masterMemo: string | null;
  // 교회가 연결한 자체 도메인 대표 호스트. 미연결이면 null.
  customDomain: string | null;
  // 공개 홈페이지 템플릿 ID. 미지정 시 'default'.
  siteTemplate: string;
  // 추천인 이벤트: 이 교회의 추천 코드(미발급이면 null).
  referralCode: string | null;
  // 이 교회가 입력한 추천인 교회 이름(미입력이면 null).
  referredByChurchName: string | null;
  // 이 교회 코드로 가입한 교회 수.
  referredCount: number;
  isTest: boolean;
  // 소유자 마지막 접속(세션 갱신) 시각. 접속 이력 없으면 null.
  lastActivity: string | null;
};

export type OwnerCandidate = {
  id: number;
  name: string;
  loginId: string;
  phone: string;
  role: "master" | "owner" | "admin" | "member";
  churchName: string | null;
};

export type EmailTemplate = {
  id: number;
  name: string;
  subject: string;
  content: string;
  createdAt: string;
};

export type SmsRecipientStatus = "sent" | "failed" | "excluded";

export type SmsRecipientResult = {
  phone: string;
  status: SmsRecipientStatus;
  reason: string | null;
};

export type BulkSmsResult = {
  total: number;
  sent: number;
  failed: number;
  excluded: number;
  results: SmsRecipientResult[];
};

export type SmsLog = {
  id: number;
  /** 발송 수단. 예전 내역(필드 없음)은 문자. */
  channel?: "sms" | "alimtalk";
  senderId: number;
  senderName: string;
  subject: string;
  content: string;
  results: SmsRecipientResult[];
  total: number;
  sent: number;
  failed: number;
  excluded: number;
  createdAt: string;
};

export type AlimtalkTemplate = {
  id: number;
  title: string;
  /** CoolSMS 알림톡 템플릿 ID */
  templateId: string;
  /** 템플릿 본문 (CoolSMS 조회 실패 시 null) */
  content: string | null;
  /** 변수 목록, 예: ["#{교회명}"] */
  variables: string[];
  /** 카카오 검수 상태 (APPROVED 등, 조회 실패 시 null) */
  status: string | null;
  createdAt: string;
};

export type SmsTemplate = {
  id: number;
  name: string;
  subject: string;
  content: string;
  createdAt: string;
};

export type ChurchRole = "owner" | "admin" | "member";

/** 교회 권한: master(모든 영역 + 결제·자료 + 권한 정하기) · site(홈페이지) · saints(성도관리) · finance(재정 관리) · ppt(주보로 PPT 만들기) */
export type ChurchPermission = "master" | "site" | "saints" | "finance" | "ppt";

export type ChurchMember = {
  id: number;
  loginId: string;
  name: string;
  phone: string;
  role: string;
  churchRole: ChurchRole;
  createdAt: string;
  /** 만든 사람은 전부, 일반 회원은 빈 배열 */
  permissions?: ChurchPermission[];
};

export const onchurchExport = {
  /** 5분짜리 티켓을 받아 교회 자료 ZIP 주소를 만든다 (교회 대표만, 아니면 403). */
  downloadUrl: async () => {
    const { ticket } = await request<{ ticket: string }>("/onchurch/export/ticket", { method: "POST", auth: true });
    return `${API_BASE}/onchurch/export/download?ticket=${encodeURIComponent(ticket)}`;
  },
};

export const onchurchChurchMember = {
  listMine: () =>
    request<{ members: ChurchMember[] }>("/onchurch/church-members/me", { method: "GET", auth: true }).then(
      (r) => r.members ?? [],
    ),
  /** 회원 권한을 통째로 정한다(교회 마스터만). 하나라도 있으면 관리자 페이지에 들어온다. */
  setPermissions: (id: number, permissions: ChurchPermission[]) =>
    request<{ permissions: ChurchPermission[] }>(`/onchurch/church-members/me/${id}/permissions`, {
      method: "PUT",
      auth: true,
      body: JSON.stringify({ permissions }),
    }).then((r) => r.permissions ?? []),
  changeRole: (id: number, role: "admin" | "member") =>
    request<unknown>(`/onchurch/church-members/me/${id}/role`, {
      method: "PUT",
      auth: true,
      body: JSON.stringify({ role }),
    }),
  remove: (id: number) =>
    request<unknown>(`/onchurch/church-members/me/${id}`, { method: "DELETE", auth: true }),
};

export type SaintGender = "male" | "female";

export type ChurchSaint = {
  id: number;
  name: string;
  photoUrl: string | null;
  birthDate: string | null;
  gender: SaintGender | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  position: string | null;
  ordinationDate: string | null;
  faithLevel: string | null;
  memo: string | null;
  isFavorite: boolean;
  tags: SaintTag[];
};

export type SaintTag = {
  id: number;
  name: string;
};

export type SaintPrayer = {
  id: number;
  content: string;
  createdAt: string;
};

export type ChurchSaintWriteInput = {
  name: string;
  photoUrl: string | null;
  birthDate: string | null;
  gender: SaintGender | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  position: string | null;
  ordinationDate: string | null;
  faithLevel: string | null;
  tagIds: number[];
};

export type SaintRelation = {
  id: number;
  relation: string;
  relatedSaintId: number;
  relatedSaintName: string;
  relatedSaintPhotoUrl: string | null;
};

export const onchurchChurchSaint = {
  listMine: () =>
    request<{ saints: ChurchSaint[] }>("/onchurch/saints/me", { method: "GET", auth: true }).then(
      (r) => r.saints ?? [],
    ),
  create: (input: ChurchSaintWriteInput) =>
    request<ChurchSaint>("/onchurch/saints/me", { method: "POST", auth: true, body: JSON.stringify(input) }),
  bulkCreate: (saints: ChurchSaintWriteInput[]) =>
    request<{ createdCount: number }>("/onchurch/saints/me/bulk", { method: "POST", auth: true, body: JSON.stringify({ saints }) }),
  update: (id: number, input: ChurchSaintWriteInput) =>
    request<ChurchSaint>(`/onchurch/saints/me/${id}`, { method: "PUT", auth: true, body: JSON.stringify(input) }),
  remove: (id: number) =>
    request<unknown>(`/onchurch/saints/me/${id}`, { method: "DELETE", auth: true }),
  listRelations: (saintId: number) =>
    request<{ relations: SaintRelation[] }>(`/onchurch/saints/me/${saintId}/relations`, { method: "GET", auth: true }).then(
      (r) => r.relations ?? [],
    ),
  addRelation: (saintId: number, relatedSaintId: number, relation: string) =>
    request<unknown>(`/onchurch/saints/me/${saintId}/relations`, {
      method: "POST",
      auth: true,
      body: JSON.stringify({ relatedSaintId, relation }),
    }),
  removeRelation: (relationId: number) =>
    request<unknown>(`/onchurch/saints/me/relations/${relationId}`, { method: "DELETE", auth: true }),
  updateMemo: (saintId: number, memo: string | null) =>
    request<ChurchSaint>(`/onchurch/saints/me/${saintId}/memo`, { method: "PUT", auth: true, body: JSON.stringify({ memo }) }),
  updateFavorite: (saintId: number, isFavorite: boolean) =>
    request<ChurchSaint>(`/onchurch/saints/me/${saintId}/favorite`, { method: "PUT", auth: true, body: JSON.stringify({ isFavorite }) }),
  listTags: () =>
    request<{ tags: SaintTag[] }>("/onchurch/saints/me/tags", { method: "GET", auth: true }).then((r) => r.tags ?? []),
  createTag: (name: string) =>
    request<SaintTag>("/onchurch/saints/me/tags", { method: "POST", auth: true, body: JSON.stringify({ name }) }),
  removeTag: (tagId: number) =>
    request<unknown>(`/onchurch/saints/me/tags/${tagId}`, { method: "DELETE", auth: true }),
  setTags: (saintId: number, tagIds: number[]) =>
    request<unknown>(`/onchurch/saints/me/${saintId}/tags`, { method: "PUT", auth: true, body: JSON.stringify({ tagIds }) }),
  listPrayers: (saintId: number) =>
    request<{ prayers: SaintPrayer[] }>(`/onchurch/saints/me/${saintId}/prayers`, { method: "GET", auth: true }).then(
      (r) => r.prayers ?? [],
    ),
  addPrayer: (saintId: number, content: string) =>
    request<unknown>(`/onchurch/saints/me/${saintId}/prayers`, { method: "POST", auth: true, body: JSON.stringify({ content }) }),
  removePrayer: (prayerId: number) =>
    request<unknown>(`/onchurch/saints/me/prayers/${prayerId}`, { method: "DELETE", auth: true }),
};

export type Visitation = {
  id: number;
  saintId: number | null;
  saintName: string;
  participants: string | null;
  minister: string;
  type: string;
  date: string;
  content: string | null;
};

export type VisitationWriteInput = {
  saintId: number;
  saintName: string;
  participants: string | null;
  minister: string;
  type: string;
  date: string;
  content: string | null;
};

export type VisitationType = {
  id: number;
  name: string;
};

export const onchurchVisitation = {
  listMine: () =>
    request<{ visitations: Visitation[] }>("/onchurch/visitations/me", { method: "GET", auth: true }).then(
      (r) => r.visitations ?? [],
    ),
  listBySaint: (saintId: number) =>
    request<{ visitations: Visitation[] }>(`/onchurch/visitations/me/by-saint/${saintId}`, { method: "GET", auth: true }).then(
      (r) => r.visitations ?? [],
    ),
  create: (input: VisitationWriteInput) =>
    request<Visitation>("/onchurch/visitations/me", { method: "POST", auth: true, body: JSON.stringify(input) }),
  update: (id: number, input: VisitationWriteInput) =>
    request<Visitation>(`/onchurch/visitations/me/${id}`, { method: "PUT", auth: true, body: JSON.stringify(input) }),
  remove: (id: number) =>
    request<unknown>(`/onchurch/visitations/me/${id}`, { method: "DELETE", auth: true }),
  listTypes: () =>
    request<{ types: VisitationType[] }>("/onchurch/visitations/me/types", { method: "GET", auth: true }).then(
      (r) => r.types ?? [],
    ),
  createType: (name: string) =>
    request<VisitationType>("/onchurch/visitations/me/types", { method: "POST", auth: true, body: JSON.stringify({ name }) }),
  removeType: (id: number) =>
    request<unknown>(`/onchurch/visitations/me/types/${id}`, { method: "DELETE", auth: true }),
};

export type FinanceKind = "income" | "expense";
export const FINANCE_METHODS = ["현금", "계좌이체", "카드", "기타"] as const;
export type FinanceMethod = (typeof FINANCE_METHODS)[number];

export type FinanceEntryInput = {
  kind: FinanceKind;
  date: string;
  category: string;
  amount: number;
  person: string | null;
  saintId: number | null;
  method: FinanceMethod | null;
  memo: string | null;
};

export type FinanceEntry = FinanceEntryInput & { id: number };
export type FinanceCategory = { id: number; name: string };
export type FinanceCategories = Record<FinanceKind, FinanceCategory[]>;

export type FinanceLedger = {
  month: string;
  openingBalance: number;
  /** 이 달 1일 기준 잔액 */
  carryOver: number;
  entries: FinanceEntry[];
  categories: FinanceCategories;
};

export type FinanceReport = {
  year: number;
  carryIn: number;
  rows: { kind: FinanceKind; category: string; months: number[]; total: number }[];
};

export type FinanceGiver = { person: string; saintId: number | null; total: number; count: number };

export const onchurchFinance = {
  ledger: (month: string) =>
    request<FinanceLedger>(`/onchurch/finance/me/ledger?month=${encodeURIComponent(month)}`, { method: "GET", auth: true }),
  report: (year: number) => request<FinanceReport>(`/onchurch/finance/me/report?year=${year}`, { method: "GET", auth: true }),
  givers: (year: number) =>
    request<{ year: number; items: FinanceGiver[] }>(`/onchurch/finance/me/givers?year=${year}`, { method: "GET", auth: true }).then(
      (r) => r.items ?? [],
    ),
  create: (input: FinanceEntryInput) =>
    request<FinanceEntry>("/onchurch/finance/me/entries", { method: "POST", auth: true, body: JSON.stringify(input) }),
  createMany: (entries: FinanceEntryInput[]) =>
    request<{ count: number }>("/onchurch/finance/me/entries/bulk", { method: "POST", auth: true, body: JSON.stringify({ entries }) }),
  update: (id: number, input: FinanceEntryInput) =>
    request<FinanceEntry>(`/onchurch/finance/me/entries/${id}`, { method: "PUT", auth: true, body: JSON.stringify(input) }),
  remove: (id: number) => request<unknown>(`/onchurch/finance/me/entries/${id}`, { method: "DELETE", auth: true }),
  addCategory: (kind: FinanceKind, name: string) =>
    request<FinanceCategories>("/onchurch/finance/me/categories", { method: "POST", auth: true, body: JSON.stringify({ kind, name }) }),
  removeCategory: (id: number) =>
    request<FinanceCategories>(`/onchurch/finance/me/categories/${id}`, { method: "DELETE", auth: true }),
  setOpeningBalance: (openingBalance: number) =>
    request<{ openingBalance: number }>("/onchurch/finance/me/opening-balance", {
      method: "PUT",
      auth: true,
      body: JSON.stringify({ openingBalance }),
    }),
};

export type AttendanceSession = {
  date: string;
  serviceType: string;
  count: number;
};

export type AttendanceStats = {
  weeks: number;
  windowDates: number;
  trend: { date: string; count: number }[];
  byService: { serviceType: string; occurrences: number; total: number }[];
  perSaint: { saintId: number; count: number }[];
};

export const onchurchAttendance = {
  getSession: (date: string, serviceType: string) =>
    request<{ saintIds: number[] }>(
      `/onchurch/attendances/me?date=${encodeURIComponent(date)}&serviceType=${encodeURIComponent(serviceType)}`,
      { method: "GET", auth: true },
    ).then((r) => r.saintIds ?? []),
  mark: (date: string, serviceType: string, saintId: number, present: boolean) =>
    request<unknown>("/onchurch/attendances/me/mark", {
      method: "PUT",
      auth: true,
      body: JSON.stringify({ date, serviceType, saintId, present }),
    }),
  listSessions: () =>
    request<{ sessions: AttendanceSession[] }>("/onchurch/attendances/me/sessions", { method: "GET", auth: true }).then(
      (r) => r.sessions ?? [],
    ),
  stats: (weeks: number) =>
    request<AttendanceStats>(`/onchurch/attendances/me/stats?weeks=${weeks}`, { method: "GET", auth: true }),
};

// 추천인 이벤트 현황(GET/PUT /onchurch/churches/me/referral 공통 응답).
export type MyReferral = {
  // 우리 교회 코드 — 다른 교회에게 알려주는 값.
  code: string;
  // 우리 코드를 입력하고 가입한 교회 수.
  referredCount: number;
  // 우리가 입력한 추천인 교회 이름. 미입력이면 null.
  referredByChurchName: string | null;
  // 추천인 코드를 입력할 수 있는 상태인지(미입력 + 첫 결제 확인 전).
  canApply: boolean;
};

export const onchurchChurch = {
  getMine: () =>
    // isTest: 교회 소유자가 테스트 계정인지 — 새 관리자 화면 등 시험 기능은 이 값이 true 인 교회에만 노출한다.
    request<{ church: Church | null; subscription: Subscription; churchRole: ChurchRole | null; isTest?: boolean; permissions?: ChurchPermission[] }>("/onchurch/churches/me", {
      method: "GET",
      auth: true,
    }),
  upsertMine: (input: UpsertChurchInput) =>
    request<Church>("/onchurch/churches/me", {
      method: "PUT",
      auth: true,
      body: JSON.stringify({
        slug: input.slug,
        name: input.name,
        eng: input.eng ?? null,
        tagline: input.tagline ?? null,
        phone: input.phone ?? null,
        email: input.email ?? null,
        address: input.address ?? null,
        representative: input.representative ?? null,
        businessNo: input.businessNo ?? null,
        logoUrl: input.logoUrl ?? null,
        youtubeUrl: input.youtubeUrl ?? null,
        instagramUrl: input.instagramUrl ?? null,
        liveUrl: input.liveUrl ?? null,
        isLive: input.isLive ?? false,
        enabledPages: input.enabledPages,
        homeSectionOrder: input.homeSectionOrder ?? [],
        ...(input.aboutTabOrder ? { aboutTabOrder: input.aboutTabOrder } : {}),
        homeQuickLinks: input.homeQuickLinks ?? [],
        homeCustomLink: input.homeCustomLink ?? null,
        siteLang: input.siteLang ?? "ko",
      }),
    }),
  // 우리 교회 추천 코드 + 추천 현황. 코드가 없으면 서버가 이 호출 시점에 발급한다.
  getReferral: () =>
    request<MyReferral>("/onchurch/churches/me/referral", { method: "GET", auth: true }),
  // 다른 교회의 추천인 코드 입력(1회, 첫 결제 확인 전까지). 갱신된 추천 현황을 반환한다.
  applyReferralCode: (code: string) =>
    request<MyReferral>("/onchurch/churches/me/referral", {
      method: "PUT",
      auth: true,
      body: JSON.stringify({ code }),
    }),
  updateSiteTemplate: (siteTemplate: string) =>
    request<Church>("/onchurch/churches/me/site-template", {
      method: "PUT",
      auth: true,
      body: JSON.stringify({ siteTemplate }),
    }),
  // 디자인 설정(섹션별 기본/모던 + 색) 저장. null 이면 미설정으로 되돌린다.
  updateSiteDesign: (siteDesign: SiteDesign | null) =>
    request<Church>("/onchurch/churches/me/site-design", {
      method: "PUT",
      auth: true,
      body: JSON.stringify({ colors: siteDesign?.colors ?? null, sections: siteDesign?.sections ?? null }),
    }),
  publish: (isPublished: boolean) =>
    request<{ church: Church; subscription: Subscription }>("/onchurch/churches/me/publish", {
      method: "PUT",
      auth: true,
      body: JSON.stringify({ isPublished }),
    }),
  checkSlug: (slug: string) =>
    request<{ available: boolean }>(`/onchurch/churches/check-slug?slug=${encodeURIComponent(slug)}`, {
      method: "GET",
      auth: true,
    }),
};

// 공개 범위: 전체공개 | 회원공개(이 교회 교인으로 로그인해야 본문이 보임)
export type CustomPageVisibility = "public" | "member";

export type CustomPage = {
  id: number;
  slug: string;
  title: string;
  summary: string | null;
  blocks: unknown;
  sortOrder: number;
  isActive: boolean;
  visibility: CustomPageVisibility;
  // 공개 조회 전용 — 회원공개 페이지를 열람 권한 없이 열면 true (blocks 는 빈 배열)
  locked?: boolean;
};

export type CustomPageInput = {
  slug: string;
  title: string;
  summary: string | null;
  blocks: unknown[];
  isActive: boolean;
  visibility: CustomPageVisibility;
};

export const onchurchCustomPage = {
  listMine: () =>
    request<{ pages: CustomPage[] }>("/onchurch/custom-pages/me", { method: "GET", auth: true }),
  create: (input: CustomPageInput) =>
    request<CustomPage>("/onchurch/custom-pages/me", { method: "POST", auth: true, body: JSON.stringify(input) }),
  update: (id: number, input: CustomPageInput) =>
    request<CustomPage>(`/onchurch/custom-pages/me/${id}`, { method: "PUT", auth: true, body: JSON.stringify(input) }),
  setActive: (id: number, isActive: boolean) =>
    request<CustomPage>(`/onchurch/custom-pages/me/${id}/active`, { method: "PUT", auth: true, body: JSON.stringify({ isActive }) }),
  reorder: (orderedIds: number[]) =>
    request<{ pages: CustomPage[] }>("/onchurch/custom-pages/me/reorder", { method: "PUT", auth: true, body: JSON.stringify({ orderedIds }) }),
  remove: (id: number) =>
    request<unknown>(`/onchurch/custom-pages/me/${id}`, { method: "DELETE", auth: true }),
  // 공개 페이지 본문. auth:true 라 로그인 상태면 토큰을 붙여(만료면 갱신해) 회원공개 본문까지 받고, 비로그인은 익명 조회.
  getPublic: (slug: string, pageSlug: string) =>
    request<CustomPage>(`/onchurch/sites/${encodeURIComponent(slug)}/custom-pages/${encodeURIComponent(pageSlug)}`, {
      method: "GET",
      auth: true,
    }),
};

export type Banner = {
  id: number;
  title: string;
  description: string | null;
  imageUrl: string | null;
  videoUrl: string | null;
  linkUrl: string | null;
  sortOrder: number;
  isActive: boolean;
};

export type BannerWriteInput = {
  imageUrl?: string | null;
  videoUrl?: string | null;
  linkUrl?: string | null;
  sortOrder: number;
};

export type PublicBanner = {
  id: number | null;
  title: string;
  description: string | null;
  imageUrl: string | null;
  videoUrl: string | null;
  linkUrl: string | null;
  isDefault: boolean;
};

export type BannerType = "image" | "video";

export const onchurchBanner = {
  listMine: () =>
    request<{ bannerType: BannerType; banners: Banner[] }>("/onchurch/banners/me", { method: "GET", auth: true }),
  setType: (type: BannerType) =>
    request<unknown>("/onchurch/banners/me/type", {
      method: "PUT",
      auth: true,
      body: JSON.stringify({ type }),
    }),
  create: (input: BannerWriteInput) =>
    request<Banner>("/onchurch/banners/me", {
      method: "POST",
      auth: true,
      body: JSON.stringify({
        imageUrl: input.imageUrl ?? null,
        videoUrl: input.videoUrl ?? null,
        linkUrl: input.linkUrl ?? null,
        sortOrder: input.sortOrder,
      }),
    }),
  update: (id: number, input: BannerWriteInput) =>
    request<Banner>(`/onchurch/banners/me/${id}`, {
      method: "PUT",
      auth: true,
      body: JSON.stringify({
        imageUrl: input.imageUrl ?? null,
        videoUrl: input.videoUrl ?? null,
        linkUrl: input.linkUrl ?? null,
        sortOrder: input.sortOrder,
      }),
    }),
  remove: (id: number) =>
    request<unknown>(`/onchurch/banners/me/${id}`, { method: "DELETE", auth: true }),
  listPublic: (slug: string) =>
    request<{ banners: PublicBanner[] }>(`/onchurch/sites/${encodeURIComponent(slug)}/banners`, {
      method: "GET",
    }),
};

export type NoticeAttachment = {
  url: string;
  name: string;
  size: number;
  mimeType: string;
};

export type Notice = {
  id: number;
  seqNo: number | null;
  category: string | null;
  title: string;
  content: string | null;
  imageUrls: string[];
  attachments: NoticeAttachment[];
  author: string | null;
  isPinned: boolean;
  isActive: boolean;
  publishedAt: string | null;
  createdAt: string;
};

export type NoticeWriteInput = {
  category?: string | null;
  title: string;
  content?: string | null;
  imageUrls?: string[];
  attachments?: NoticeAttachment[];
  author?: string | null;
  isPinned: boolean;
  isActive: boolean;
  publishedAt?: string | null;
};

export type NoticeCategoryItem = {
  id: number;
  name: string;
  sortOrder: number;
  isActive: boolean;
  isAll: boolean;
};

export type NoticeCategoryWriteInput = {
  name: string;
  sortOrder: number;
  isActive: boolean;
};

export const onchurchNoticeCategory = {
  listMine: () =>
    request<{ categories: NoticeCategoryItem[] }>("/onchurch/notice-categories/me", { method: "GET", auth: true }).then(
      (r) => r.categories ?? [],
    ),
  create: (input: NoticeCategoryWriteInput) =>
    request<NoticeCategoryItem>("/onchurch/notice-categories/me", { method: "POST", auth: true, body: JSON.stringify(input) }),
  restoreAll: () =>
    request<{ categories: NoticeCategoryItem[] }>("/onchurch/notice-categories/me/all", { method: "POST", auth: true }).then(
      (r) => r.categories ?? [],
    ),
  update: (id: number, input: NoticeCategoryWriteInput) =>
    request<NoticeCategoryItem>(`/onchurch/notice-categories/me/${id}`, { method: "PUT", auth: true, body: JSON.stringify(input) }),
  remove: (id: number) =>
    request<unknown>(`/onchurch/notice-categories/me/${id}`, { method: "DELETE", auth: true }),
};

export const onchurchNotice = {
  listMine: () =>
    request<{ notices: Notice[] }>("/onchurch/notices/me", { method: "GET", auth: true }),
  create: (input: NoticeWriteInput) =>
    request<Notice>("/onchurch/notices/me", {
      method: "POST",
      auth: true,
      body: JSON.stringify({
        category: input.category ?? null,
        title: input.title,
        content: input.content ?? null,
        imageUrls: input.imageUrls ?? [],
        attachments: input.attachments ?? [],
        author: input.author ?? null,
        isPinned: input.isPinned,
        isActive: input.isActive,
        publishedAt: input.publishedAt ?? null,
      }),
    }),
  update: (id: number, input: NoticeWriteInput) =>
    request<Notice>(`/onchurch/notices/me/${id}`, {
      method: "PUT",
      auth: true,
      body: JSON.stringify({
        category: input.category ?? null,
        title: input.title,
        content: input.content ?? null,
        imageUrls: input.imageUrls ?? [],
        attachments: input.attachments ?? [],
        author: input.author ?? null,
        isPinned: input.isPinned,
        isActive: input.isActive,
        publishedAt: input.publishedAt ?? null,
      }),
    }),
  remove: (id: number) =>
    request<unknown>(`/onchurch/notices/me/${id}`, { method: "DELETE", auth: true }),
  listPublic: (slug: string, opts?: { category?: string; keyword?: string; page?: number; size?: number }) => {
    const qs = new URLSearchParams();
    if (opts?.category && opts.category !== "전체") qs.set("category", opts.category);
    if (opts?.keyword?.trim()) qs.set("keyword", opts.keyword.trim());
    if (opts?.page) qs.set("page", String(opts.page));
    if (opts?.size) qs.set("size", String(opts.size));
    const query = qs.toString();
    const path = `/onchurch/sites/${encodeURIComponent(slug)}/notices${query ? `?${query}` : ""}`;
    return request<{ notices: Notice[]; totalCount: number }>(path, { method: "GET" });
  },
  listPublicCategories: (slug: string) =>
    request<{ categories: NoticeCategoryItem[] }>(
      `/onchurch/sites/${encodeURIComponent(slug)}/notice-categories`,
      { method: "GET" },
    ).then((r) => r.categories ?? []),
};

export type EventItem = {
  id: number;
  title: string;
  description: string | null;
  location: string | null;
  startAt: string;
  endAt: string | null;
  isAllDay: boolean;
};

export type EventWriteInput = {
  title: string;
  description?: string | null;
  location?: string | null;
  startAt: string;
  endAt?: string | null;
  isAllDay: boolean;
};

export const onchurchEvent = {
  listMine: () =>
    request<{ events: EventItem[] }>("/onchurch/events/me", { method: "GET", auth: true }),
  create: (input: EventWriteInput) =>
    request<EventItem>("/onchurch/events/me", {
      method: "POST",
      auth: true,
      body: JSON.stringify({
        title: input.title,
        description: input.description ?? null,
        location: input.location ?? null,
        startAt: input.startAt,
        endAt: input.endAt ?? null,
        isAllDay: input.isAllDay,
      }),
    }),
  update: (id: number, input: EventWriteInput) =>
    request<EventItem>(`/onchurch/events/me/${id}`, {
      method: "PUT",
      auth: true,
      body: JSON.stringify({
        title: input.title,
        description: input.description ?? null,
        location: input.location ?? null,
        startAt: input.startAt,
        endAt: input.endAt ?? null,
        isAllDay: input.isAllDay,
      }),
    }),
  remove: (id: number) =>
    request<unknown>(`/onchurch/events/me/${id}`, { method: "DELETE", auth: true }),
  listPublic: (slug: string, opts?: { from?: string; to?: string }) => {
    const qs = new URLSearchParams();
    if (opts?.from) qs.set("from", opts.from);
    if (opts?.to) qs.set("to", opts.to);
    const query = qs.toString();
    const path = `/onchurch/sites/${encodeURIComponent(slug)}/events${query ? `?${query}` : ""}`;
    return request<{ events: EventItem[] }>(path, { method: "GET" });
  },
};

export type Pastor = {
  id: number;
  name: string;
  role: string | null;
  eng: string | null;
  message: string | null;
  longMessage: string | null;
  photoUrl: string | null;
};

export type PastorWriteInput = {
  name: string;
  role?: string | null;
  eng?: string | null;
  message?: string | null;
  longMessage?: string | null;
  photoUrl?: string | null;
};

export type VisionItem = {
  id: number;
  ko: string;
  en: string | null;
  description: string | null;
  sortOrder: number;
};

export type VisionWriteInput = {
  ko: string;
  en?: string | null;
  description?: string | null;
  sortOrder: number;
};

export type HistoryItem = {
  id: number;
  year: string;
  title: string;
  description: string | null;
  sortOrder: number;
};

export type HistoryWriteInput = {
  year: string;
  title: string;
  description?: string | null;
  sortOrder: number;
};

export type StaffMember = {
  id: number;
  name: string;
  groupName?: string | null;
  role: string | null;
  area: string | null;
  photoUrl: string | null;
  phone: string | null;
  email: string | null;
  sortOrder: number;
};

export type StaffWriteInput = {
  name: string;
  groupName?: string | null;
  role?: string | null;
  area?: string | null;
  photoUrl?: string | null;
  phone?: string | null;
  email?: string | null;
  sortOrder: number;
};

export type PublicAbout = {
  pastor: Pastor | null;
  visions: VisionItem[];
  histories: HistoryItem[];
  staffs: StaffMember[];
};

export const onchurchPastor = {
  getMine: () =>
    request<{ pastor: Pastor | null }>("/onchurch/pastors/me", { method: "GET", auth: true }),
  upsertMine: (input: PastorWriteInput) =>
    request<Pastor>("/onchurch/pastors/me", {
      method: "PUT",
      auth: true,
      body: JSON.stringify({
        name: input.name,
        role: input.role ?? null,
        eng: input.eng ?? null,
        message: input.message ?? null,
        longMessage: input.longMessage ?? null,
        photoUrl: input.photoUrl ?? null,
      }),
    }),
};

export const onchurchVision = {
  listMine: () =>
    request<{ visions: VisionItem[] }>("/onchurch/visions/me", { method: "GET", auth: true }).then((r) => r.visions ?? []),
  create: (input: VisionWriteInput) =>
    request<VisionItem>("/onchurch/visions/me", { method: "POST", auth: true, body: JSON.stringify(input) }),
  update: (id: number, input: VisionWriteInput) =>
    request<VisionItem>(`/onchurch/visions/me/${id}`, { method: "PUT", auth: true, body: JSON.stringify(input) }),
  remove: (id: number) =>
    request<unknown>(`/onchurch/visions/me/${id}`, { method: "DELETE", auth: true }),
};

export const onchurchHistory = {
  listMine: () =>
    request<{ histories: HistoryItem[] }>("/onchurch/histories/me", { method: "GET", auth: true }).then((r) => r.histories ?? []),
  create: (input: HistoryWriteInput) =>
    request<HistoryItem>("/onchurch/histories/me", { method: "POST", auth: true, body: JSON.stringify(input) }),
  update: (id: number, input: HistoryWriteInput) =>
    request<HistoryItem>(`/onchurch/histories/me/${id}`, { method: "PUT", auth: true, body: JSON.stringify(input) }),
  remove: (id: number) =>
    request<unknown>(`/onchurch/histories/me/${id}`, { method: "DELETE", auth: true }),
};

export const onchurchStaff = {
  listMine: () =>
    request<{ staffs: StaffMember[] }>("/onchurch/staffs/me", { method: "GET", auth: true }).then((r) => r.staffs ?? []),
  create: (input: StaffWriteInput) =>
    request<StaffMember>("/onchurch/staffs/me", { method: "POST", auth: true, body: JSON.stringify(input) }),
  update: (id: number, input: StaffWriteInput) =>
    request<StaffMember>(`/onchurch/staffs/me/${id}`, { method: "PUT", auth: true, body: JSON.stringify(input) }),
  remove: (id: number) =>
    request<unknown>(`/onchurch/staffs/me/${id}`, { method: "DELETE", auth: true }),
};

export type TransportationItem = {
  id: number;
  icon: string | null;
  tag: string;
  title: string;
  description: string | null;
  sortOrder: number;
  isActive: boolean;
};

export type TransportationWriteInput = {
  icon?: string | null;
  tag: string;
  title: string;
  description?: string | null;
  sortOrder: number;
  isActive: boolean;
};

export const onchurchTransportation = {
  listMine: () =>
    request<{ transportations: TransportationItem[] }>("/onchurch/transportations/me", { method: "GET", auth: true }).then(
      (r) => r.transportations ?? [],
    ),
  create: (input: TransportationWriteInput) =>
    request<TransportationItem>("/onchurch/transportations/me", { method: "POST", auth: true, body: JSON.stringify(input) }),
  update: (id: number, input: TransportationWriteInput) =>
    request<TransportationItem>(`/onchurch/transportations/me/${id}`, { method: "PUT", auth: true, body: JSON.stringify(input) }),
  remove: (id: number) =>
    request<unknown>(`/onchurch/transportations/me/${id}`, { method: "DELETE", auth: true }),
};

export const onchurchAbout = {
  listPublic: (slug: string) =>
    request<PublicAbout>(`/onchurch/sites/${encodeURIComponent(slug)}/about`, { method: "GET" }),
};

export type WorshipServiceTag = "WEEK" | "DAILY";

export type WorshipServiceItem = {
  id: number;
  tag: WorshipServiceTag;
  name: string;
  time: string;
  meta: string | null;
  isFeatured: boolean;
  sortOrder: number;
  isActive: boolean;
};

export type WorshipServiceWriteInput = {
  tag: WorshipServiceTag;
  name: string;
  time: string;
  meta?: string | null;
  isFeatured: boolean;
  sortOrder: number;
  isActive: boolean;
};

export const onchurchWorshipService = {
  listMine: () =>
    request<{ services: WorshipServiceItem[] }>("/onchurch/worship-services/me", { method: "GET", auth: true }).then(
      (r) => r.services ?? [],
    ),
  create: (input: WorshipServiceWriteInput) =>
    request<WorshipServiceItem>("/onchurch/worship-services/me", { method: "POST", auth: true, body: JSON.stringify(input) }),
  update: (id: number, input: WorshipServiceWriteInput) =>
    request<WorshipServiceItem>(`/onchurch/worship-services/me/${id}`, { method: "PUT", auth: true, body: JSON.stringify(input) }),
  remove: (id: number) =>
    request<unknown>(`/onchurch/worship-services/me/${id}`, { method: "DELETE", auth: true }),
};

// ── 주보 (Bulletin) ─────────────────────────────────────────────
export type BulletinWorshipOrderItem = { item: string; detail: string | null; leader: string | null };
export type BulletinWorshipServiceItem = { name: string; time: string; meta: string | null };
export type BulletinStaffItem = { name: string; role: string | null; area: string | null };
export type BulletinNewsItem = { title: string; content: string | null };
export type BulletinVolunteerItem = { key: string; value: string };

export type Bulletin = {
  id: number;
  templateId: string;
  serviceDate: string | null;
  locationImageUrl: string | null;
  issueNo: string | null;
  coverVerse: string | null;
  coverVerseRef: string | null;
  worshipOrder: BulletinWorshipOrderItem[];
  worshipServices: BulletinWorshipServiceItem[];
  staff: BulletinStaffItem[];
  news: BulletinNewsItem[];
  volunteers: BulletinVolunteerItem[];
};

export type BulletinWriteInput = {
  templateId?: string;
  serviceDate: string | null;
  locationImageUrl: string | null;
  issueNo: string | null;
  coverVerse: string | null;
  coverVerseRef: string | null;
  worshipOrder: BulletinWorshipOrderItem[];
  worshipServices: BulletinWorshipServiceItem[];
  staff: BulletinStaffItem[];
  news: BulletinNewsItem[];
  volunteers: BulletinVolunteerItem[];
};

export const onchurchBulletin = {
  getMine: () =>
    request<{ bulletin: Bulletin | null }>("/onchurch/bulletins/me", { method: "GET", auth: true }).then(
      (r) => r.bulletin,
    ),
  upsertMine: (input: BulletinWriteInput) =>
    request<Bulletin>("/onchurch/bulletins/me", { method: "PUT", auth: true, body: JSON.stringify(input) }),
};

// 마스터: 예배 PPT 성경 본문 등록 상태
export type BibleStatus = { version: string | null; count: number };

// 파일 업로드는 JSON 요청 함수(request)를 쓰지 않는다. 오래 걸릴 수 있어 만료된 토큰은 보내기 전에 갱신한다.
async function postFile<T>(path: string, file: File, fallback: string, fields: Record<string, string> = {}): Promise<T> {
  let accessToken = getAccessToken();
  if (accessToken && isAccessTokenExpired()) {
    const refreshed = await refreshTokens();
    if (refreshed) accessToken = refreshed.accessToken;
  }
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.append(key, value);
  form.append("file", file);
  const res = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
    body: form,
  });
  const body = await res.json().catch(() => null);
  if (!res.ok || !body?.item) {
    const raw = body?.message;
    throw new ApiError(Array.isArray(raw) ? raw.join("\n") : raw ?? fallback, body?.code ?? "ERROR", res.status);
  }
  return body.item as T;
}

export type WorshipPptUsage = {
  used?: number;
  limit: number | null;
  remaining: number | null;
};

// 주보 한 장으로 서버가 만드는 예배 PPT. 주보에 예배가 여럿이면 files 도 여럿이다.
export type WorshipPptJob = {
  id: number;
  status: "pending" | "processing" | "done" | "failed";
  bulletinName: string;
  templateId: string;
  // editable: 웹에서 열어 고칠 수 있는지(편집 기능 전에 만든 파일은 false)
  files: { name: string; slides: number; editable?: boolean }[];
  error: string | null;
  createdAt: string;
};

// 서버(worship-slides.ts)와 같은 슬라이드 데이터. 위치·크기는 인치(13.33×7.5), 글자 크기·줄 간격은 pt, 색은 # 없는 6자리.
export type DeckPara = { text: string; bold?: boolean; after?: number };
export type DeckBox = { x: number; y: number; w: number; h: number };
export type DeckText = DeckBox & {
  type: "text";
  paras: DeckPara[];
  size: number;
  color: string;
  font: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  align: "left" | "center" | "right";
  valign: "top" | "middle" | "bottom";
  line?: number;
};
// src 는 저장소 키. 화면에는 images[src] 주소로 보여 준다.
export type DeckImage = DeckBox & { type: "image"; src: string };
export type DeckShape = DeckBox & { type: "rect" | "roundRect"; fill?: string; line?: string; lineWidth?: number; radius?: number };
export type DeckElement = DeckText | DeckImage | DeckShape;
export type DeckSlide = { bg: string; elements: DeckElement[] };
export type Deck = { version: 1; title: string; slides: DeckSlide[] };

export const onchurchWorshipPpt = {
  usage: () => request<WorshipPptUsage>("/onchurch/worship-ppt/usage", { auth: true, cache: "no-store" }),
  // 서버가 주보 읽기부터 PPT 까지 만든다. 화면을 닫아도 계속된다.
  createJob: (file: File, options: { templateId: string; main: string; point: string }) =>
    postFile<WorshipPptJob>("/onchurch/worship-ppt/jobs", file, "주보를 올리지 못했어요. 잠시 후 다시 시도해 주세요.", options),
  listJobs: () => request<{ items: WorshipPptJob[] }>("/onchurch/worship-ppt/jobs", { auth: true, cache: "no-store" }),
  // 5분 동안 쓸 수 있는 내려받기 주소
  downloadUrl: (id: number, index: number) =>
    request<{ url: string; name: string }>(`/onchurch/worship-ppt/jobs/${id}/files/${index}`, { auth: true, cache: "no-store" }),
  deleteJob: (id: number) => request<unknown>(`/onchurch/worship-ppt/jobs/${id}/delete`, { method: "POST", auth: true }),
  // 웹에서 열기 — 슬라이드 데이터와 그림 주소(6시간)
  getDeck: (id: number, index: number) =>
    request<{ name: string; deck: Deck; images: Record<string, string> }>(`/onchurch/worship-ppt/jobs/${id}/files/${index}/deck`, { auth: true, cache: "no-store" }),
  // 고친 슬라이드 저장. 서버가 .pptx 도 다시 만든다.
  saveDeck: (id: number, index: number, deck: Deck) =>
    request<{ slides: number }>(`/onchurch/worship-ppt/jobs/${id}/files/${index}/deck`, { method: "POST", auth: true, body: JSON.stringify({ deck }) }),
  uploadImage: (id: number, index: number, file: File) =>
    postFile<{ key: string; url: string; ratio: number }>(`/onchurch/worship-ppt/jobs/${id}/files/${index}/images`, file, "그림을 올리지 못했어요. 잠시 후 다시 시도해 주세요."),
};

export type WorshipPptChurchUsage = {
  churchId: number;
  // 지워진 교회면 null
  churchName: string | null;
  slug: string | null;
  isTest: boolean;
  // 주보 한 번 올림 = PPT 작업 하나. uploads = done + failed + working
  uploadsThisMonth: number;
  doneThisMonth: number;
  failedThisMonth: number;
  working: number;
  // 만든 PPT 파일 수(주보 하나에 예배가 여럿이면 여러 개)
  filesThisMonth: number;
  uploadsTotal: number;
  doneTotal: number;
  failedTotal: number;
  filesTotal: number;
  lastUsedAt: string;
};

export type WorshipPptFailure = {
  jobId: number;
  churchId: number;
  churchName: string | null;
  bulletinName: string;
  error: string | null;
  createdAt: string;
};

// 마스터: 교회별 예배 PPT 사용 횟수
export const onchurchMasterWorshipPpt = {
  listUsage: () => request<{ items: WorshipPptChurchUsage[]; failures?: WorshipPptFailure[] }>("/onchurch/master/worship-ppt-usage", { auth: true, cache: "no-store" }),
  // 한 교회가 만든 PPT(최근 100개). deleted: 교회가 목록에서 지움(파일 없음), hasBulletin: 주보 원본이 남아 있음
  listChurchJobs: (churchId: number) =>
    request<{ items: (WorshipPptJob & { deleted: boolean; hasBulletin: boolean })[] }>(`/onchurch/master/worship-ppt-usage/churches/${churchId}/jobs`, { auth: true, cache: "no-store" }),
  // 5분 동안 쓸 수 있는 내려받기 주소
  downloadUrl: (jobId: number, index: number) =>
    request<{ url: string; name: string }>(`/onchurch/master/worship-ppt-jobs/${jobId}/files/${index}`, { auth: true, cache: "no-store" }),
  bulletinUrl: (jobId: number) => request<{ url: string; name: string }>(`/onchurch/master/worship-ppt-jobs/${jobId}/bulletin`, { auth: true, cache: "no-store" }),
};

// 마스터: 예배 PPT 성경 본문 등록·삭제
export const onchurchMasterBible = {
  getStatus: () => request<BibleStatus>("/onchurch/master/bible", { method: "GET", auth: true }),
  upload: (file: File) => postFile<BibleStatus>("/onchurch/master/bible", file, "성경 본문을 등록하지 못했습니다."),
  clear: () => request<BibleStatus>("/onchurch/master/bible/delete", { method: "POST", auth: true }),
};

export type SermonSeriesItem = {
  id: number;
  name: string;
  sortOrder: number;
  isActive: boolean;
  isAll: boolean;
};

export type SermonSeriesWriteInput = {
  name: string;
  sortOrder: number;
  isActive: boolean;
};

export type SermonItem = {
  id: number;
  seriesId: number | null;
  title: string;
  pastor: string | null;
  date: string | null;
  duration: string | null;
  videoUrl: string | null;
  thumbnailUrl: string | null;
  bulletinUrl: string | null;
  summary: string | null;
  isFeatured: boolean;
  sortOrder: number;
  isActive: boolean;
};

export type SermonWriteInput = {
  seriesId: number | null;
  title: string;
  pastor?: string | null;
  date?: string | null;
  duration?: string | null;
  videoUrl?: string | null;
  thumbnailUrl?: string | null;
  bulletinUrl?: string | null;
  summary?: string | null;
  isFeatured: boolean;
  sortOrder: number;
  isActive: boolean;
};

export const onchurchSermonSeries = {
  listMine: () =>
    request<{ series: SermonSeriesItem[] }>("/onchurch/sermon-series/me", { method: "GET", auth: true }).then(
      (r) => r.series ?? [],
    ),
  create: (input: SermonSeriesWriteInput) =>
    request<SermonSeriesItem>("/onchurch/sermon-series/me", { method: "POST", auth: true, body: JSON.stringify(input) }),
  restoreAll: () =>
    request<{ series: SermonSeriesItem[] }>("/onchurch/sermon-series/me/all", { method: "POST", auth: true }).then(
      (r) => r.series ?? [],
    ),
  update: (id: number, input: SermonSeriesWriteInput) =>
    request<SermonSeriesItem>(`/onchurch/sermon-series/me/${id}`, { method: "PUT", auth: true, body: JSON.stringify(input) }),
  remove: (id: number) =>
    request<unknown>(`/onchurch/sermon-series/me/${id}`, { method: "DELETE", auth: true }),
};

export const onchurchSermon = {
  listMine: () =>
    request<{ sermons: SermonItem[] }>("/onchurch/sermons/me", { method: "GET", auth: true }).then(
      (r) => r.sermons ?? [],
    ),
  create: (input: SermonWriteInput) =>
    request<SermonItem>("/onchurch/sermons/me", { method: "POST", auth: true, body: JSON.stringify(input) }),
  update: (id: number, input: SermonWriteInput) =>
    request<SermonItem>(`/onchurch/sermons/me/${id}`, { method: "PUT", auth: true, body: JSON.stringify(input) }),
  remove: (id: number) =>
    request<unknown>(`/onchurch/sermons/me/${id}`, { method: "DELETE", auth: true }),
};

export type GalleryCategoryItem = {
  id: number;
  name: string;
  sortOrder: number;
  isActive: boolean;
  isAll: boolean;
};

export type GalleryCategoryWriteInput = {
  name: string;
  sortOrder: number;
  isActive: boolean;
};

// 갤러리 사진 공개 범위: 전체공개(public) | 회원공개(member).
export type GalleryVisibility = "public" | "member";

export type GalleryItemRow = {
  id: number;
  categoryId: number | null;
  batchId: string | null;
  title: string;
  date: string | null;
  photoUrl: string | null;
  grad: string | null;
  visibility: GalleryVisibility;
  sortOrder: number;
  isActive: boolean;
};

export type GalleryWriteInput = {
  categoryId: number | null;
  batchId?: string | null;
  title: string;
  date?: string | null;
  photoUrl?: string | null;
  grad?: string | null;
  visibility?: GalleryVisibility;
  sortOrder: number;
  isActive: boolean;
};

export const onchurchGalleryCategory = {
  listMine: () =>
    request<{ categories: GalleryCategoryItem[] }>("/onchurch/gallery-categories/me", { method: "GET", auth: true }).then(
      (r) => r.categories ?? [],
    ),
  create: (input: GalleryCategoryWriteInput) =>
    request<GalleryCategoryItem>("/onchurch/gallery-categories/me", { method: "POST", auth: true, body: JSON.stringify(input) }),
  restoreAll: () =>
    request<{ categories: GalleryCategoryItem[] }>("/onchurch/gallery-categories/me/all", { method: "POST", auth: true }).then(
      (r) => r.categories ?? [],
    ),
  update: (id: number, input: GalleryCategoryWriteInput) =>
    request<GalleryCategoryItem>(`/onchurch/gallery-categories/me/${id}`, { method: "PUT", auth: true, body: JSON.stringify(input) }),
  remove: (id: number) =>
    request<unknown>(`/onchurch/gallery-categories/me/${id}`, { method: "DELETE", auth: true }),
};

export type GalleryGroupPhoto = {
  id: number;
  photoUrl: string | null;
  grad: string | null;
  title: string;
  date: string | null;
};

// 공개 갤러리 카드 = batch_id로 묶인 사진 묶음(앨범). 묶지 않은 사진은 1장짜리 묶음.
export type GalleryGroup = {
  groupKey: string;
  categoryId: number | null;
  title: string;
  date: string | null;
  coverUrl: string | null;
  grad: string | null;
  count: number;
  photos: GalleryGroupPhoto[];
};

export const onchurchGallery = {
  listMine: () =>
    request<{ galleries: GalleryItemRow[] }>("/onchurch/galleries/me", { method: "GET", auth: true }).then(
      (r) => r.galleries ?? [],
    ),
  create: (input: GalleryWriteInput) =>
    request<GalleryItemRow>("/onchurch/galleries/me", { method: "POST", auth: true, body: JSON.stringify(input) }),
  update: (id: number, input: GalleryWriteInput) =>
    request<GalleryItemRow>(`/onchurch/galleries/me/${id}`, { method: "PUT", auth: true, body: JSON.stringify(input) }),
  remove: (id: number) =>
    request<unknown>(`/onchurch/galleries/me/${id}`, { method: "DELETE", auth: true }),
  listPublic: (slug: string, opts?: { categoryId?: number | null; page?: number; size?: number }) => {
    const qs = new URLSearchParams();
    if (opts?.categoryId != null) qs.set("categoryId", String(opts.categoryId));
    if (opts?.page) qs.set("page", String(opts.page));
    if (opts?.size) qs.set("size", String(opts.size));
    const query = qs.toString();
    const path = `/onchurch/sites/${encodeURIComponent(slug)}/galleries${query ? `?${query}` : ""}`;
    // auth: 로그인한 교인이면 토큰을 함께 보내 회원공개 사진까지 받는다 (비로그인은 헤더 없이 전체공개만).
    return request<{ categories: GalleryCategoryItem[]; groups: GalleryGroup[]; totalCount: number }>(path, {
      method: "GET",
      auth: true,
    });
  },
};

export type InquiryItem = {
  id: number;
  question: string;
  answer: string | null;
  answeredAt: string | null;
  status: "pending" | "answered";
  createdAt: string;
};

export const onchurchInquiry = {
  listMine: () =>
    request<{ inquiries: InquiryItem[] }>("/onchurch/inquiries/me", { method: "GET", auth: true }).then(
      (r) => r.inquiries ?? [],
    ),
  create: (question: string) =>
    request<InquiryItem>("/onchurch/inquiries/me", {
      method: "POST",
      auth: true,
      body: JSON.stringify({ question }),
    }),
};

// ── 교제 게시판 (Community) ─────────────────────────────
export type CommunityPost = {
  id: number;
  category: string | null;
  authorName: string;
  authorId: number;
  title: string;
  content: string | null;
  photoUrls: string[];
  photoRatio: "1:1" | "4:5";
  videoUrl: string | null;
  commentCount: number;
  createdAt: string;
};

export type CommunityComment = {
  id: number;
  postId: number;
  authorId: number;
  authorName: string;
  content: string;
  createdAt: string;
};

export type CommunityManagePost = CommunityPost & {
  isHidden: boolean;
  reportCount: number;
};

export type CommunityPostWriteInput = {
  category?: string | null;
  title: string;
  content?: string | null;
  photoUrls?: string[];
  photoRatio?: "1:1" | "4:5";
  videoUrl?: string | null;
};

export type CommunityCategoryItem = {
  id: number;
  name: string;
  sortOrder: number;
  isActive: boolean;
};

export type CommunityCategoryWriteInput = {
  name: string;
  sortOrder: number;
  isActive: boolean;
};

export type CommunityBlock = { userId: number; name: string; createdAt: string };

// 온교회 앱 알림 받기 (새 공지·설교·앨범·교제 글, 내 글의 댓글). 저장 전엔 켜짐. 기기 토큰 등록은 앱이 직접 한다.
export const onchurchPush = {
  getPreferences: () =>
    request<{ enabled: boolean }>("/onchurch/push/preferences", { method: "GET", auth: true }),
  setEnabled: (enabled: boolean) =>
    request<{ enabled: boolean }>("/onchurch/push/preferences", { method: "PUT", auth: true, body: JSON.stringify({ enabled }) }),
};

export const onchurchCommunity = {
  listPublic: (slug: string, opts?: { category?: string; page?: number; size?: number }) => {
    const qs = new URLSearchParams();
    if (opts?.category && opts.category !== "전체") qs.set("category", opts.category);
    if (opts?.page) qs.set("page", String(opts.page));
    if (opts?.size) qs.set("size", String(opts.size));
    const query = qs.toString();
    const path = `/onchurch/sites/${encodeURIComponent(slug)}/community-posts${query ? `?${query}` : ""}`;
    return request<{ posts: CommunityPost[]; totalCount: number }>(path, { method: "GET" });
  },
  getPublic: (slug: string, id: number) =>
    request<CommunityPost>(`/onchurch/sites/${encodeURIComponent(slug)}/community-posts/${id}`, { method: "GET" }),
  report: (slug: string, id: number) =>
    request<unknown>(`/onchurch/sites/${encodeURIComponent(slug)}/community-posts/${id}/report`, { method: "POST" }),
  create: (input: CommunityPostWriteInput) =>
    request<CommunityPost>("/onchurch/community-posts/me", {
      method: "POST",
      auth: true,
      body: JSON.stringify({
        category: input.category ?? null,
        title: input.title,
        content: input.content ?? null,
        photoUrls: input.photoUrls ?? [],
        videoUrl: input.videoUrl ?? null,
      }),
    }),
  update: (id: number, input: CommunityPostWriteInput) =>
    request<CommunityPost>(`/onchurch/community-posts/me/${id}`, {
      method: "PUT",
      auth: true,
      body: JSON.stringify({
        category: input.category ?? null,
        title: input.title,
        content: input.content ?? null,
        photoUrls: input.photoUrls ?? [],
        videoUrl: input.videoUrl ?? null,
      }),
    }),
  remove: (id: number) =>
    request<unknown>(`/onchurch/community-posts/me/${id}`, { method: "DELETE", auth: true }),
  // 댓글
  listComments: (slug: string, postId: number) =>
    request<{ comments: CommunityComment[] }>(`/onchurch/sites/${encodeURIComponent(slug)}/community-posts/${postId}/comments`, {
      method: "GET",
    }).then((r) => r.comments ?? []),
  createComment: (postId: number, content: string) =>
    request<CommunityComment>(`/onchurch/community-posts/me/${postId}/comments`, {
      method: "POST",
      auth: true,
      body: JSON.stringify({ content }),
    }),
  removeComment: (id: number) =>
    request<unknown>(`/onchurch/community-posts/me/comments/${id}`, { method: "DELETE", auth: true }),
  // 사용자 차단 — 차단한 성도의 글·댓글은 내 화면에서 숨긴다.
  listBlocks: () =>
    request<{ blocks: CommunityBlock[] }>("/onchurch/community-blocks/me", { method: "GET", auth: true }).then((r) => r.blocks ?? []),
  block: (userId: number) =>
    request<unknown>("/onchurch/community-blocks/me", { method: "POST", auth: true, body: JSON.stringify({ userId }) }),
  unblock: (userId: number) =>
    request<unknown>(`/onchurch/community-blocks/me/${userId}`, { method: "DELETE", auth: true }),
  // 관리자 사후 관리
  listManage: () =>
    request<{ posts: CommunityManagePost[] }>("/onchurch/community-posts/manage", { method: "GET", auth: true }).then(
      (r) => r.posts ?? [],
    ),
  setHidden: (id: number, isHidden: boolean) =>
    request<CommunityManagePost>(`/onchurch/community-posts/manage/${id}/hide`, {
      method: "PUT",
      auth: true,
      body: JSON.stringify({ isHidden }),
    }),
  removeManage: (id: number) =>
    request<unknown>(`/onchurch/community-posts/manage/${id}`, { method: "DELETE", auth: true }),
};

export const onchurchCommunityCategory = {
  listMine: () =>
    request<{ categories: CommunityCategoryItem[] }>("/onchurch/community-categories/me", { method: "GET", auth: true }).then(
      (r) => r.categories ?? [],
    ),
  listPublic: (slug: string) =>
    request<{ categories: CommunityCategoryItem[] }>(`/onchurch/sites/${encodeURIComponent(slug)}/community-categories`, {
      method: "GET",
    }).then((r) => r.categories ?? []),
  create: (input: CommunityCategoryWriteInput) =>
    request<CommunityCategoryItem>("/onchurch/community-categories/me", { method: "POST", auth: true, body: JSON.stringify(input) }),
  update: (id: number, input: CommunityCategoryWriteInput) =>
    request<CommunityCategoryItem>(`/onchurch/community-categories/me/${id}`, { method: "PUT", auth: true, body: JSON.stringify(input) }),
  remove: (id: number) =>
    request<unknown>(`/onchurch/community-categories/me/${id}`, { method: "DELETE", auth: true }),
};
