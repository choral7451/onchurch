"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { ApiError, onchurchAuth, saveLogin } from "@/lib/api-client";
import { AddressPicker } from "@/components/address-picker";
import { addSignupSecond, flushTrack, startSignup, track } from "@/lib/landing-track";
import { buildChurchSiteUrl } from "@/lib/site-host";
import { SIGNUP_STEP_IDS, STEP_HEAD } from "@/lib/signup-steps";

declare global {
  interface Window {
    gtag?: (...args: unknown[]) => void;
  }
}

type PhoneStatus = "idle" | "code-sent" | "verifying" | "verified";
type FormStatus = "idle" | "submitting" | "error" | "success";

const CODE_TTL_SECONDS = 300;
const IDLE_MS = 30_000; // 이만큼 아무 조작이 없으면 자리를 비운 것으로 보고 머문 시간을 세지 않는다(랜딩과 같은 기준).

// 회원가입 절차를 없애고, 가입 후 나오던 '시작 가이드'를 앞으로 당긴 통합 위저드.
// 교회 이름 → 담임목사·서브도메인 → 연락처를 채운 뒤 휴대폰 인증 + 약관 동의를 받아
// 그 정보로 계정을 자동 생성한다(아이디=서브도메인, 이름=교회이름, 비밀번호=임시비번은 문자 발송).
// 예배는 주일예배/오전 11:00 기본값으로 자동 전송하고 입력 단계는 두지 않는다.
// 진행 표시는 인증까지 포함해 STEP n/4 하나의 스텝퍼로 보여준다.
// 첫 단계는 교회 이름 한 칸만 받는다 — 가입 화면에 온 방문 대부분이 첫 단계(3칸)에서 아무것도
// 입력하지 않고 나가서(2026-12-02 전환 분석: 14명 중 12명), 시작 부담을 줄였다.
const STEPS = ["교회 이름", "홈페이지 주소", "연락처"] as const;
const VERIFY_STEP = STEPS.length; // 3 — 본인 인증 및 약관 동의 단계
const LAST_STEP = VERIFY_STEP;
const TOTAL_STEPS = LAST_STEP + 1; // 4 — 인증 포함 전체 단계 수

function formatPhone(raw: string) {
  const d = raw.replace(/[^0-9]/g, "").slice(0, 11);
  if (d.length < 4) return d;
  if (d.length < 8) return `${d.slice(0, 3)}-${d.slice(3)}`;
  return `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}`;
}

// 전환 분석용 오류 기록. 서버 메시지에는 입력값이 섞일 수 있어 정해진 이름과 오류 코드만 보낸다.
function trackError(name: string, err?: unknown) {
  const key = err instanceof ApiError ? `${name} (${err.code})` : name;
  track({ name: "signup_error", key });
}

function digitsOnly(s: string) {
  return s.replace(/[^0-9]/g, "");
}

// 서브도메인 = 로그인 아이디. 소문자/숫자/하이픈, 4자 이상(처음·끝은 하이픈 불가).
const SLUG_RE = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// 인스타·페이스북 앱 안에서 연 화면 — 그 자리에서 가입하기 부담스러운 사람에게 링크를 문자로 보내 둔다.
// 테스트용으로 주소에 ?link_offer=1 을 붙이면 PC 에서도 보인다.
const IN_APP = /Instagram|FBAN|FBAV/i;
const noSubscribe = () => () => {};
function useShowSignupLink(): boolean {
  return useSyncExternalStore(
    noSubscribe,
    () => IN_APP.test(navigator.userAgent) || new URLSearchParams(location.search).has("link_offer"),
    () => false,
  );
}

function SignupLinkOffer() {
  const show = useShowSignupLink();
  const [open, setOpen] = useState(false);
  const [phone, setPhone] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [msg, setMsg] = useState("");

  if (!show) return null;

  async function send() {
    const digits = digitsOnly(phone);
    if (!/^01\d{8,9}$/.test(digits)) {
      setMsg("휴대폰 번호를 다시 확인해 주세요.");
      return;
    }
    setState("sending");
    setMsg("");
    try {
      await onchurchAuth.sendSignupLink(digits);
      track({ name: "click_signup_link_sent", key: "signup-link-sent", label: "가입 링크 문자 받음" });
      flushTrack();
      setState("sent");
    } catch (err) {
      setMsg(err instanceof ApiError ? err.message : "문자를 보내지 못했습니다. 잠시 뒤 다시 눌러 주세요.");
      setState("idle");
    }
  }

  const mail = (
    <svg className="signup-link-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="5" width="18" height="14" rx="2.5" />
      <path d="m4 7 8 6 8-6" />
    </svg>
  );

  if (state === "sent") {
    return (
      <div className="signup-link-card is-done" role="status">
        {mail}
        <div className="signup-link-text">
          <b>문자로 가입 링크를 보냈어요</b>
          <span>편하실 때 문자 속 주소로 이어서 가입하세요. PC 주소창에 입력해도 됩니다.</span>
        </div>
      </div>
    );
  }

  if (!open) {
    return (
      <button
        type="button"
        className="signup-link-card is-button"
        onClick={() => {
          setOpen(true);
          track({ name: "click_signup_link", key: "signup-link-open", label: "가입 링크 받기 열기" });
        }}
      >
        {mail}
        <span className="signup-link-text">
          <b>지금은 바쁘신가요?</b>
          <span>가입 링크를 문자로 받아 두고 나중에 이어서 하세요.</span>
        </span>
        <span className="signup-link-go" aria-hidden="true">›</span>
      </button>
    );
  }

  return (
    <div className="signup-link-card is-open">
      <div className="signup-link-head">
        {mail}
        <b>가입 링크를 문자로 보내드려요</b>
      </div>
      <div className="signup-link-row">
        <input
          type="tel"
          inputMode="numeric"
          autoComplete="tel"
          placeholder="010-0000-0000"
          aria-label="가입 링크를 받을 휴대폰 번호"
          value={phone}
          autoFocus
          onChange={(e) => setPhone(formatPhone(e.target.value))}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void send();
            }
          }}
        />
        <button type="button" className="btn btn-primary" onClick={send} disabled={state === "sending"}>
          {state === "sending" ? "보내는 중" : "받기"}
        </button>
      </div>
      {msg ? <p className="signup-link-error">{msg}</p> : <p className="signup-link-note">번호는 링크 발송과 가입 확인에만 씁니다.</p>}
    </div>
  );
}

export function SignupForm() {
  const [step, setStep] = useState(0);

  // 4단계 입력값
  const [slug, setSlug] = useState("");
  const [churchName, setChurchName] = useState("");
  const [churchPhone, setChurchPhone] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [address, setAddress] = useState("");
  const [pastorName, setPastorName] = useState("");
  // 예배는 입력 단계 없이 기본값으로 자동 전송한다.
  const [worshipName] = useState("주일예배");
  const [worshipTime] = useState("오전 11:00");

  // 서브도메인 중복확인
  const [slugChecking, setSlugChecking] = useState(false);
  const [slugError, setSlugError] = useState("");

  // 휴대폰 인증
  const [code, setCode] = useState("");
  const [phoneStatus, setPhoneStatus] = useState<PhoneStatus>("idle");
  const [phoneSending, setPhoneSending] = useState(false);
  const [phoneMsg, setPhoneMsg] = useState<{ kind: "info" | "error" | "success"; text: string } | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [agree, setAgree] = useState(false);
  // 추천인 코드(선택). 코드가 있는 사람만 펼쳐서 입력한다 — 기본은 접어 두어 가입 단계를 늘리지 않는다.
  const [referralOpen, setReferralOpen] = useState(false);
  const [referralCode, setReferralCode] = useState("");

  const [status, setStatus] = useState<FormStatus>("idle");
  const [errorMsg, setErrorMsg] = useState("");
  // '다음/가입' 클릭 시 충족 안 된 조건 목록 — 비어 있지 않으면 안내 모달을 띄운다.
  const [validationErrors, setValidationErrors] = useState<string[]>([]);

  const codeInputRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  // 한 번에 한 단계만 렌더되므로, 각 단계 첫 입력란에 이 ref를 달아 현재 단계 입력란을 가리킨다.
  const firstInputRef = useRef<HTMLInputElement>(null);
  // 서브도메인 중복 확인 결과 캐시(slug → 사용 가능 여부). '다음' 클릭 시 await 없이 동기로
  // 읽어 넘어가기 위함 — iOS Safari는 탭 제스처의 동기 흐름 안에서만 keyboard/caret을 띄운다.
  const slugCheckCacheRef = useRef<Map<string, boolean>>(new Map());

  // flushSync로 단계 전환을 탭 핸들러 안에서 동기 커밋한 뒤, 곧바로 그 단계 첫 입력란에
  // 포커스한다. iOS Safari는 사용자 제스처의 동기 호출 스택 안에서 focus()가 실행돼야만
  // 키보드/커서를 띄우므로, setStep(비동기 렌더)+autoFocus로는 커서가 안 뜬다.
  function advanceTo(next: number) {
    flushSync(() => setStep(next));
    firstInputRef.current?.focus();
  }

  // 각 가입 단계가 화면에 뜰 때 signup_step 이벤트 전송 → 어느 단계에서 이탈하는지 측정.
  useEffect(() => {
    window.gtag?.("event", "signup_step", {
      step_id: SIGNUP_STEP_IDS[step] ?? String(step),
      step_index: step,
    });
    track({
      name: "signup_step",
      key: SIGNUP_STEP_IDS[step] ?? String(step),
      label: STEP_HEAD[step]?.title,
      pos: step * 10,
    });
  }, [step]);

  // 전환 분석용: 어디서 들어와 얼마나 머물렀는지. 위의 첫 단계 기록까지 바로 보내야 하므로 그 아래에 둔다.
  useEffect(() => {
    if (!startSignup()) return;

    let lastInput = Date.now();
    const onInput = () => {
      lastInput = Date.now();
    };
    const inputs = ["scroll", "pointerdown", "pointermove", "keydown", "touchstart", "input"];
    inputs.forEach((t) => window.addEventListener(t, onInput, { passive: true }));

    const interval = setInterval(() => {
      if (document.visibilityState !== "visible" || Date.now() - lastInput > IDLE_MS) return;
      const seconds = addSignupSecond();
      // 나갈 때 전송이 막히는 브라우저가 있어 중간에도 보낸다. 3·10·30초는 머문 시간을 나누는 기준.
      if (seconds === 3 || seconds === 10 || seconds === 30 || (seconds > 0 && seconds % 60 === 0)) flushTrack();
    }, 1000);

    // 1초 뒤에 보내려던 기록을 화면을 떠나기 전에 보낸다.
    const onHide = () => {
      if (document.visibilityState === "hidden") flushTrack();
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", flushTrack);

    return () => {
      inputs.forEach((t) => window.removeEventListener(t, onInput));
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", flushTrack);
      flushTrack();
    };
  }, []);

  // 전환 분석용: 직접 누르거나 입력한 칸의 '이름'만 기록한다(입력한 내용은 보내지 않는다).
  // 자동 포커스는 방문자가 한 행동이 아니므로 focus 로 세지 않는다.
  function trackField(e: React.SyntheticEvent<HTMLFormElement>) {
    const el = e.target;
    if (!(el instanceof HTMLInputElement) || !formRef.current?.contains(el)) return;
    const label = el.getAttribute("aria-label") || el.labels?.[0]?.textContent || el.placeholder;
    const index = Array.from(formRef.current.querySelectorAll("input")).indexOf(el);
    track({ name: "signup_field", key: el.id || label, label, pos: step * 100 + index });
  }

  // 단계 전환 시 포커스는 advanceTo(flushSync + focus)가 탭 제스처 동기 흐름 안에서 처리한다.
  // step 0 첫 입력란만 초기 페이지 로드 시(데스크톱) 포커스되도록 autoFocus를 유지한다
  // — iOS는 제스처 없는 초기 로드에서 어차피 키보드를 안 띄운다.

  // 서브도메인을 입력하는 동안 미리 중복 확인해 결과를 캐시한다. 그래야 '다음' 클릭 시
  // await 없이 넘어가 모바일에서 교회 연락처 입력란에 커서가 바로 뜬다(1→2단계).
  useEffect(() => {
    const s = slug.trim();
    if (s.length < 4 || slugCheckCacheRef.current.has(s)) return;
    const t = setTimeout(async () => {
      try {
        const res = await onchurchAuth.checkLoginId(s);
        slugCheckCacheRef.current.set(s, res.available);
        if (!res.available) {
          setSlugError("이미 사용 중인 서브도메인입니다.");
          trackError("이미 사용 중인 서브도메인");
        }
      } catch {
        // 사전 확인 실패는 캐시하지 않는다 → goNext에서 다시 확인한다.
      }
    }, 500);
    return () => clearTimeout(t);
  }, [slug]);

  useEffect(() => {
    if (phoneStatus !== "code-sent" || secondsLeft <= 0) return;
    const t = setInterval(() => setSecondsLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(t);
  }, [phoneStatus, secondsLeft]);

  // 연락처(전화)가 바뀌면 인증 상태를 초기화한다.
  useEffect(() => {
    setPhoneStatus("idle");
    setPhoneMsg(null);
    setSecondsLeft(0);
    setCode("");
  }, [phone]);

  async function sendCode() {
    if (digitsOnly(phone).length < 10) {
      setPhoneMsg({ kind: "error", text: "올바른 휴대전화 번호를 입력해주세요." });
      return;
    }
    setPhoneSending(true);
    setPhoneMsg(null);
    try {
      await onchurchAuth.sendVerification(phone);
      setPhoneStatus("code-sent");
      track({ name: "signup_step", key: "code-sent", label: "인증번호 받음", pos: VERIFY_STEP * 10 + 1 });
      setSecondsLeft(CODE_TTL_SECONDS);
      setPhoneMsg({ kind: "info", text: "인증번호가 발송되었습니다. 5분 안에 입력해주세요." });
      setTimeout(() => codeInputRef.current?.focus(), 50);
    } catch (err) {
      trackError("인증번호 발송 실패", err);
      setPhoneMsg({ kind: "error", text: err instanceof ApiError ? err.message : "인증번호 발송에 실패했습니다." });
    } finally {
      setPhoneSending(false);
    }
  }

  async function verifyCode() {
    if (!/^\d{6}$/.test(code)) {
      setPhoneMsg({ kind: "error", text: "6자리 숫자 인증번호를 입력해주세요." });
      return;
    }
    if (secondsLeft <= 0) {
      trackError("인증번호 만료");
      setPhoneMsg({ kind: "error", text: "인증번호가 만료되었습니다. 다시 발송해주세요." });
      return;
    }
    setPhoneStatus("verifying");
    setPhoneMsg(null);
    try {
      await onchurchAuth.verifyCode(phone, code);
      setPhoneStatus("verified");
      track({ name: "signup_step", key: "verified", label: "휴대폰 인증 완료", pos: VERIFY_STEP * 10 + 2 });
      setPhoneMsg(null);
    } catch (err) {
      setPhoneStatus("code-sent");
      trackError("인증번호 확인 실패", err);
      setPhoneMsg({ kind: "error", text: err instanceof ApiError ? err.message : "인증번호 검증에 실패했습니다." });
    }
  }

  type StepValues = {
    slug: string;
    churchName: string;
    pastorName: string;
    churchPhone: string;
    email: string;
    address: string;
  };

  // in-app 브라우저(인스타그램 등)의 자동완성/구글 주소 위젯은 DOM input 에만 값을 쓰고
  // React onChange 를 발생시키지 않는 경우가 있다. 그러면 화면엔 값이 보여도 state 는 비어
  // 검증이 막혀 '다음' 버튼이 안 켜진다. → 검증·진행 직전(및 blur)에 실제 input 값을 읽어 동기화.
  const readInput = (id: string): string | null => {
    const el = formRef.current?.querySelector<HTMLInputElement>(`#${id}`);
    return el ? el.value : null;
  };

  // 현재 렌더된 input 의 DOM 값을 읽어 state 에 반영하고, 반영된 값 묶음을 반환한다.
  // (렌더되지 않은 단계의 필드는 querySelector 가 null → 기존 state 값을 유지)
  function syncFromDom(): StepValues {
    const rawSlug = readInput("signup-slug");
    const v: StepValues = {
      churchName: readInput("signup-church-name") ?? churchName,
      pastorName: readInput("signup-pastor") ?? pastorName,
      slug: rawSlug == null ? slug : rawSlug.toLowerCase().replace(/[^a-z0-9-]/g, ""),
      churchPhone: readInput("signup-church-phone") ?? churchPhone,
      email: readInput("signup-email") ?? email,
      address: readInput("signup-address") ?? address,
    };
    if (v.churchName !== churchName) setChurchName(v.churchName);
    if (v.pastorName !== pastorName) setPastorName(v.pastorName);
    if (v.slug !== slug) setSlug(v.slug);
    if (v.churchPhone !== churchPhone) setChurchPhone(v.churchPhone);
    if (v.email !== email) setEmail(v.email);
    if (v.address !== address) setAddress(v.address);
    return v;
  }

  // 값 묶음 기준으로 충족 안 된 조건 메시지를 모은다. 비어 있으면 통과.
  // '다음'을 눌렀을 때 무엇이 빠졌는지 모달로 그대로 안내하는 데 쓴다.
  function stepErrors(s: number, v: StepValues): string[] {
    const errs: string[] = [];
    if (s === 0) {
      if (!v.churchName.trim()) errs.push("교회 이름을 입력해 주세요.");
    } else if (s === 1) {
      if (!v.pastorName.trim()) errs.push("담임목사 성함을 입력해 주세요.");
      if (!(v.slug.length >= 4 && SLUG_RE.test(v.slug)))
        errs.push("서브도메인은 소문자·숫자·하이픈 4자 이상으로 입력해 주세요.");
    } else if (s === 2) {
      if (!v.churchPhone.trim()) errs.push("교회 연락처를 입력해 주세요.");
      if (!v.email.trim()) errs.push("이메일을 입력해 주세요.");
      else if (!EMAIL_RE.test(v.email.trim())) errs.push("이메일 형식이 올바르지 않습니다.");
      if (!v.address.trim()) errs.push("주소를 입력해 주세요.");
    } else if (s === VERIFY_STEP) {
      if (phoneStatus !== "verified") errs.push("휴대폰 본인 인증을 완료해 주세요.");
      if (!agree) errs.push("이용약관·개인정보 처리방침에 동의해 주세요.");
    }
    return errs;
  }

  async function goNext() {
    if (slugChecking) return;
    // 클릭 직전 실제 DOM 값으로 재동기화하고(자동완성 대비), 그 값 기준으로 검증한다.
    const v = syncFromDom();
    const errs = stepErrors(step, v);
    if (errs.length) {
      errs.forEach((msg) => trackError(msg));
      setValidationErrors(errs);
      return;
    }
    // 서브도메인 단계: 아이디(=서브도메인) 중복 확인. iOS Safari는 focus()가 탭 제스처의
    // 동기 흐름 안에서 실행돼야 키보드를 띄우므로, 여기서 절대 await하지 않는다(await는 제스처를
    // 끊는다). 이미 사용 중임이 확인된 값이면 막고, 아직 모르면 백그라운드로 확인만 하고 바로
    // 진행한다 — 사용 중이면 에러를 표시해 되돌아가 수정하게 하고, 최종 제출 시 서버가 재검증한다.
    if (step === 1) {
      const cached = slugCheckCacheRef.current.get(v.slug);
      if (cached === false) {
        setSlugError("이미 사용 중인 서브도메인입니다.");
        return;
      }
      if (cached === undefined) {
        void onchurchAuth
          .checkLoginId(v.slug)
          .then((res) => {
            slugCheckCacheRef.current.set(v.slug, res.available);
            if (!res.available) setSlugError("이미 사용 중인 서브도메인입니다.");
          })
          .catch(() => {
            /* 확인 실패는 무시 — 최종 제출 시 서버가 검증한다. */
          });
      }
    }
    setErrorMsg("");
    setStatus("idle");
    // 여기까지 탭 제스처 동기 흐름이 유지되므로 advanceTo의 focus()가 iOS 키보드를 띄운다.
    advanceTo(Math.min(LAST_STEP, step + 1));
  }

  async function doSignup() {
    const errs = stepErrors(LAST_STEP, syncFromDom());
    if (errs.length) {
      errs.forEach((msg) => trackError(msg));
      setValidationErrors(errs);
      return;
    }
    setStatus("submitting");
    setErrorMsg("");
    try {
      const tokens = await onchurchAuth.signupWithChurch({
        slug,
        churchName: churchName.trim(),
        phone,
        churchPhone: churchPhone.trim(),
        email: email.trim(),
        address: address.trim(),
        pastorName: pastorName.trim(),
        worshipName: worshipName.trim(),
        worshipTime: worshipTime.trim(),
        agree,
        referralCode: referralCode.trim() || null,
      });
      // 로그인하면 더는 기록하지 않으므로 토큰을 저장하기 전에 남긴다.
      track({ name: "signup_complete", key: "done" });
      flushTrack();
      // 방금 만든 교회에 로그인된 상태로 세션 스코프를 지정한다(서브도메인 이동 후에도 로그인 유지).
      saveLogin(tokens, slug);
      setStatus("success");
      // GA4 전환 이벤트 — 가입 완료. 퍼널의 마지막 단계이자 광고 전환 최적화 기준.
      window.gtag?.("event", "sign_up", { method: "onchurch" });
      // 가입 직후 사이트는 자동 공개되므로, 방금 만든 교회 홈페이지(서브도메인)로 이동한다.
      // ?welcome=1 — 첫 방문에서 "7일 무료 체험이 시작됐어요" 안내를 띄운다(components/shell/trial-welcome-modal.tsx).
      window.location.href = `${buildChurchSiteUrl(slug)}?welcome=1`;
    } catch (err) {
      trackError("가입 실패", err);
      setStatus("error");
      setErrorMsg(err instanceof ApiError ? err.message : "가입에 실패했습니다.");
    }
  }

  function onFormSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (step < LAST_STEP) {
      void goNext();
      return;
    }
    void doSignup();
  }

  // 버튼은 입력 조건으로 비활성/흐림 처리하지 않는다(항상 눌리는 상태). 조건 미충족은
  // 클릭 시 goNext/doSignup 이 DOM 값으로 검증해 안내 모달로 알려준다. 처리 중일 때만 잠근다.
  const nextDisabled = status === "submitting" || slugChecking;
  const mmss = `${String(Math.floor(secondsLeft / 60)).padStart(2, "0")}:${String(secondsLeft % 60).padStart(2, "0")}`;

  return (
    <form className="auth-form" onSubmit={onFormSubmit} onClickCapture={trackField} onInputCapture={trackField} noValidate ref={formRef}>
      <div className="signup-head">
        <div className="signup-track" aria-hidden="true">
          {Array.from({ length: TOTAL_STEPS }).map((_, i) => (
            <span key={i} className={`signup-track-seg${i <= step ? " is-active" : ""}`} />
          ))}
        </div>
        <span className="signup-step-count">STEP {step + 1} / {TOTAL_STEPS}</span>
        <h2 className="signup-step-title">{STEP_HEAD[step].title}</h2>
        <p className="signup-step-sub">{STEP_HEAD[step].sub}</p>
      </div>

      <div key={step} className="signup-step">
        {step === 0 && (
          <>
            <div className="form-row full">
              <input
                id="signup-church-name"
                ref={firstInputRef}
                type="text"
                placeholder="교회 이름"
                aria-label="교회 이름"
                value={churchName}
                onChange={(e) => setChurchName(e.target.value)}
                onBlur={syncFromDom}
                autoFocus
                required
              />
            </div>
            <p className="form-hint" style={{ marginTop: 4 }}>
              가입 전에 궁금한 점이 있으면{" "}
              <a
                href="http://pf.kakao.com/_slJXX/chat"
                target="_blank"
                rel="noopener noreferrer"
                style={{ color: "var(--accent)", fontWeight: 600, textDecoration: "underline" }}
                onClick={() => {
                  track({ name: "click_contact", key: "signup-kakao", label: "카카오톡 문의 (가입 화면)" });
                  flushTrack();
                }}
              >
                카카오톡으로 물어보세요
              </a>
              .
            </p>
          </>
        )}

        {step === 1 && (
          <>
            <div className="form-row full">
              <input
                id="signup-pastor"
                ref={firstInputRef}
                type="text"
                placeholder="담임목사 성함"
                aria-label="담임목사 성함"
                value={pastorName}
                onChange={(e) => setPastorName(e.target.value)}
                onBlur={syncFromDom}
                required
              />
            </div>
            <div className="form-row full">
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <input
                  id="signup-slug"
                  type="text"
                  autoComplete="off"
                  placeholder="서브도메인"
                  aria-label="서브도메인"
                  value={slug}
                  onChange={(e) => {
                    setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""));
                    setSlugError("");
                  }}
                  onBlur={syncFromDom}
                  minLength={4}
                  required
                  style={{ flex: 1 }}
                />
                <span style={{ color: "var(--muted)", whiteSpace: "nowrap", fontSize: 14 }}>.everychurch.co.kr</span>
              </div>
              {slugError && (
                <span className="form-hint" style={{ color: "oklch(0.55 0.15 28)" }}>{slugError}</span>
              )}
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <div className="form-row full">
              <input
                id="signup-church-phone"
                ref={firstInputRef}
                type="text"
                autoComplete="tel"
                placeholder="교회 연락처"
                aria-label="교회 연락처"
                value={churchPhone}
                onChange={(e) => setChurchPhone(e.target.value)}
                onBlur={syncFromDom}
                required
              />
            </div>
            <div className="form-row full">
              <input
                id="signup-email"
                type="email"
                autoComplete="email"
                placeholder="이메일"
                aria-label="이메일"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                onBlur={syncFromDom}
                required
              />
            </div>
            <div className="form-row full">
              <AddressPicker
                id="signup-address"
                value={address}
                onChange={setAddress}
                onBlur={syncFromDom}
                placeholder="주소"
                aria-label="주소"
                churchName={churchName}
                required
              />
            </div>
          </>
        )}

        {step === VERIFY_STEP && (
          <>
            <div className="form-row full">
              <label htmlFor="signup-verify-phone">
                가입자 휴대폰
                {phoneStatus === "verified" && (
                  <span style={{ marginLeft: 8, color: "oklch(0.5 0.13 145)", fontWeight: 600 }}>· 인증 완료</span>
                )}
              </label>
              <div style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 8 }}>
                <input
                  id="signup-verify-phone"
                  ref={firstInputRef}
                  type="tel"
                  autoComplete="tel"
                  inputMode="numeric"
                  placeholder="010-0000-0000"
                  value={phone}
                  onChange={(e) => setPhone(formatPhone(e.target.value))}
                  disabled={phoneStatus === "verified"}
                />
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={sendCode}
                  disabled={phoneStatus === "verified" || phoneSending || digitsOnly(phone).length < 10}
                  style={{ whiteSpace: "nowrap", width: 96, paddingLeft: 0, paddingRight: 0, justifyContent: "center" }}
                >
                  {phoneSending ? "발송 중" : phoneStatus === "idle" ? "인증 발송" : "재발송"}
                </button>
              </div>

              <div className={`signup-otp${phoneStatus === "verified" ? " is-hidden" : ""}`}>
                <div style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 8, marginTop: 8 }}>
                  <div style={{ position: "relative", display: "flex" }}>
                    <input
                      ref={codeInputRef}
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      placeholder="인증번호"
                      value={code}
                      onChange={(e) => setCode(e.target.value.replace(/[^0-9]/g, "").slice(0, 6))}
                      disabled={phoneStatus === "idle" || phoneStatus === "verified"}
                      style={{ paddingRight: secondsLeft > 0 ? 48 : 14, width: "100%", letterSpacing: "0.15em", fontVariantNumeric: "tabular-nums" }}
                    />
                    {secondsLeft > 0 && (
                      <span
                        style={{
                          position: "absolute",
                          right: 12,
                          top: "50%",
                          transform: "translateY(-50%)",
                          fontFamily: "var(--font-mono)",
                          fontSize: 12,
                          color: secondsLeft <= 30 ? "oklch(0.55 0.15 28)" : "var(--muted)",
                        }}
                      >
                        {mmss}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={verifyCode}
                    disabled={code.length < 6 || secondsLeft <= 0 || phoneStatus === "verifying" || phoneStatus === "verified"}
                    style={{ whiteSpace: "nowrap", width: 96, paddingLeft: 0, paddingRight: 0, justifyContent: "center" }}
                  >
                    {phoneStatus === "verified" ? "인증됨" : phoneStatus === "verifying" ? "확인 중" : "확인"}
                  </button>
                </div>
              </div>

              {phoneMsg && (
                <div className={`phone-msg phone-msg-${phoneMsg.kind}`} style={{ marginTop: 8 }}>
                  {phoneMsg.text}
                </div>
              )}
            </div>

            <div className="signup-referral">
              {referralOpen ? (
                <div className="form-row full">
                  <input
                    id="signup-referral"
                    type="text"
                    autoComplete="off"
                    placeholder="추천인 코드 (선택)"
                    aria-label="추천인 코드"
                    value={referralCode}
                    onChange={(e) => setReferralCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10))}
                    maxLength={10}
                  />
                  <span className="form-hint">결제 시 두 교회 모두 사용 기간 3개월이 추가됩니다. 나중에 관리자 화면에서도 넣을 수 있어요.</span>
                </div>
              ) : (
                <button type="button" className="signup-referral-toggle" onClick={() => setReferralOpen(true)}>
                  추천인 코드가 있나요?
                </button>
              )}
            </div>

            <label className="checkbox-row" style={{ cursor: "pointer", justifyContent: "space-between" }}>
              <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
              <span>
                <a href="/terms" target="_blank" rel="noopener noreferrer" style={{ textDecoration: "underline" }} onClick={(e) => e.stopPropagation()}>
                  이용약관
                </a>{" "}
                ·{" "}
                <a href="/privacy" target="_blank" rel="noopener noreferrer" style={{ textDecoration: "underline" }} onClick={(e) => e.stopPropagation()}>
                  개인정보 처리방침
                </a>{" "}
                동의
              </span>
            </label>

            <p className="form-hint" style={{ marginTop: 4 }}>
              가입을 완료하면 <b>아이디와 임시 비밀번호</b>를 문자로 보내드립니다. 사이트는 즉시 공개되고 7일 무료 체험이 시작됩니다.
            </p>
          </>
        )}
      </div>

      {status === "error" && errorMsg && <div className="auth-error">{errorMsg}</div>}

      <div className="signup-actions" style={{ display: "flex", gap: 8 }}>
        {step > 0 && (
          <button
            type="button"
            className="btn btn-secondary btn-lg"
            onClick={() => setStep((s) => Math.max(0, s - 1))}
            disabled={status === "submitting"}
            style={{ justifyContent: "center" }}
          >
            이전
          </button>
        )}
        <button
          type="submit"
          className="btn btn-primary btn-lg"
          disabled={nextDisabled}
          style={{ flex: 1, justifyContent: "center", opacity: nextDisabled ? 0.6 : 1, cursor: nextDisabled ? "not-allowed" : "pointer" }}
        >
          {step < LAST_STEP
            ? slugChecking && step === 1
              ? "확인 중..."
              : "다음"
            : status === "submitting"
              ? "가입 중..."
              : "가입하고 시작하기"}
        </button>
      </div>

      {step === 0 && <SignupLinkOffer />}

      {validationErrors.length > 0 && (
        <div
          className="recovery-modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => setValidationErrors([])}
        >
          <div className="recovery-modal signup-validate-modal" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="recovery-modal-close"
              aria-label="닫기"
              onClick={() => setValidationErrors([])}
            >
              ×
            </button>
            <h3 className="signup-validate-title">입력을 확인해 주세요</h3>
            <ul className="signup-validate-list">
              {validationErrors.map((msg, i) => (
                <li key={i}>{msg}</li>
              ))}
            </ul>
            <button
              type="button"
              className="btn btn-primary btn-lg"
              style={{ width: "100%", justifyContent: "center" }}
              onClick={() => setValidationErrors([])}
            >
              확인
            </button>
          </div>
        </div>
      )}
    </form>
  );
}
