"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { type Lang, pick } from "@/lib/i18n";
import { AccountRecoveryModal } from "@/components/shell/account-recovery";
import { ApiError, onchurchAuth, saveLogin } from "@/lib/api-client";
import { adminLoginCheckUrl, syncAdminLoginUrl } from "@/lib/auth-handoff";

type Tab = "login" | "join";
type PhoneStatus = "idle" | "code-sent" | "verifying" | "verified";
const CODE_TTL_SECONDS = 300;

function formatPhone(raw: string) {
  const d = raw.replace(/[^0-9]/g, "").slice(0, 11);
  if (d.length < 4) return d;
  if (d.length < 8) return `${d.slice(0, 3)}-${d.slice(3)}`;
  return `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}`;
}

/**
 * 교회 공개 사이트의 성도 로그인/가입 UI.
 * slug 종속 가입(churchId 자동 연결). 완료 후 redirectTo로 이동.
 */
export function MemberAuth({ slug, churchName, redirectTo, lang = "ko", initialTab = "login" }: { slug: string; churchName: string; redirectTo: string; lang?: Lang; initialTab?: Tab }) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>(initialTab);
  const done = () => {
    // 교회 자체 도메인에서 관리자 계정으로 로그인했으면 관리자 페이지에도 로그인하고 돌아온다(서브도메인 시절과 같게).
    const sync = syncAdminLoginUrl(slug, redirectTo);
    if (sync) {
      window.location.href = sync;
      return;
    }
    router.push(redirectTo);
    router.refresh();
  };

  // 교회 자체 도메인: 관리자 페이지에 이 교회 계정이 로그인돼 있으면 로그인 화면 없이 그 로그인을 받아 간다.
  useEffect(() => {
    if (initialTab !== "login" || new URLSearchParams(window.location.search).get("sso") === "0") return;
    const check = adminLoginCheckUrl(slug, redirectTo);
    if (check) window.location.replace(check);
  }, [slug, redirectTo, initialTab]);

  return (
    <div className="card" style={{ padding: 32 }}>
      <div className="chips" style={{ marginBottom: 24 }}>
        <div className={`chip ${tab === "login" ? "active" : ""}`} onClick={() => setTab("login")}>{pick(lang, { ko: "로그인", en: "Log in" })}</div>
        <div className={`chip ${tab === "join" ? "active" : ""}`} onClick={() => setTab("join")}>{pick(lang, { ko: "성도 가입", en: "Sign up" })}</div>
      </div>
      {tab === "login" ? (
        <LoginPane slug={slug} onDone={done} lang={lang} />
      ) : (
        <JoinPane slug={slug} churchName={churchName} onDone={done} lang={lang} />
      )}
    </div>
  );
}

function LoginPane({ slug, onDone, lang }: { slug: string; onDone: () => void; lang: Lang }) {
  const [userId, setUserId] = useState("");
  const [pw, setPw] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errMsg, setErrMsg] = useState("");
  const [recovery, setRecovery] = useState<"find-id" | "reset-pw" | null>(null);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!userId || !pw) { setErrMsg(pick(lang, { ko: "아이디와 비밀번호를 입력해주세요.", en: "Please enter your ID and password." })); return; }
    setSubmitting(true);
    setErrMsg("");
    try {
      const tokens = await onchurchAuth.login(userId, pw, slug);
      saveLogin(tokens, slug);
      onDone();
    } catch (err) {
      setErrMsg(err instanceof ApiError ? err.message : pick(lang, { ko: "로그인에 실패했습니다.", en: "Login failed." }));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
    <form className="auth-form" onSubmit={onSubmit} noValidate>
      <div className="form-row full">
        <label htmlFor="cm-id">{pick(lang, { ko: "아이디", en: "ID" })}</label>
        <input id="cm-id" type="text" autoComplete="username" value={userId} onChange={(e) => setUserId(e.target.value)} placeholder={pick(lang, { ko: "아이디", en: "ID" })} required />
      </div>
      <div className="form-row full">
        <label htmlFor="cm-pw">{pick(lang, { ko: "비밀번호", en: "Password" })}</label>
        <input id="cm-pw" type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="••••••••" required />
      </div>
      {errMsg && <div className="auth-error">{errMsg}</div>}
      <button type="submit" className="btn btn-primary btn-lg" disabled={submitting || !userId || !pw} style={{ width: "100%", justifyContent: "center" }}>
        {submitting ? pick(lang, { ko: "로그인 중...", en: "Logging in..." }) : pick(lang, { ko: "로그인", en: "Log in" })}
      </button>
      <div style={{ display: "flex", justifyContent: "center", gap: 16, marginTop: 4 }}>
        <button type="button" className="auth-link" onClick={() => setRecovery("find-id")}>{pick(lang, { ko: "아이디 찾기", en: "Find ID" })}</button>
        <span style={{ color: "var(--line)" }}>|</span>
        <button type="button" className="auth-link" onClick={() => setRecovery("reset-pw")}>{pick(lang, { ko: "비밀번호 찾기", en: "Reset password" })}</button>
      </div>
    </form>
    {recovery && <AccountRecoveryModal initialMode={recovery} churchSlug={slug} onClose={() => setRecovery(null)} lang={lang} />}
    </>
  );
}

function JoinPane({ slug, churchName, onDone, lang }: { slug: string; churchName: string; onDone: () => void; lang: Lang }) {
  const [name, setName] = useState("");
  const [userId, setUserId] = useState("");
  const [pw, setPw] = useState("");
  const [pwConfirm, setPwConfirm] = useState("");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [phoneStatus, setPhoneStatus] = useState<PhoneStatus>("idle");
  const [phoneSending, setPhoneSending] = useState(false);
  const [phoneMsg, setPhoneMsg] = useState<{ kind: "info" | "error" | "success"; text: string } | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [agree, setAgree] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errMsg, setErrMsg] = useState("");
  const codeInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (phoneStatus !== "code-sent" || secondsLeft <= 0) return;
    const t = setInterval(() => setSecondsLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(t);
  }, [phoneStatus, secondsLeft]);

  const digitsOnly = (s: string) => s.replace(/[^0-9]/g, "");

  async function sendCode() {
    if (digitsOnly(phone).length < 10) { setPhoneMsg({ kind: "error", text: pick(lang, { ko: "올바른 휴대전화 번호를 입력해주세요.", en: "Please enter a valid mobile phone number." }) }); return; }
    setPhoneSending(true);
    setPhoneMsg(null);
    try {
      await onchurchAuth.sendVerification(phone);
      setPhoneStatus("code-sent");
      setSecondsLeft(CODE_TTL_SECONDS);
      setPhoneMsg({ kind: "info", text: pick(lang, { ko: "인증번호가 발송되었습니다. 5분 안에 입력해주세요.", en: "A verification code has been sent. Please enter it within 5 minutes." }) });
      setTimeout(() => codeInputRef.current?.focus(), 50);
    } catch (err) {
      setPhoneMsg({ kind: "error", text: err instanceof ApiError ? err.message : pick(lang, { ko: "인증번호 발송에 실패했습니다.", en: "Failed to send the verification code." }) });
    } finally {
      setPhoneSending(false);
    }
  }

  async function verifyCode() {
    if (!/^\d{6}$/.test(code)) { setPhoneMsg({ kind: "error", text: pick(lang, { ko: "6자리 숫자 인증번호를 입력해주세요.", en: "Please enter the 6-digit verification code." }) }); return; }
    if (secondsLeft <= 0) { setPhoneMsg({ kind: "error", text: pick(lang, { ko: "인증번호가 만료되었습니다. 다시 발송해주세요.", en: "The verification code has expired. Please send a new one." }) }); return; }
    setPhoneStatus("verifying");
    setPhoneMsg(null);
    try {
      await onchurchAuth.verifyCode(phone, code);
      setPhoneStatus("verified");
      setPhoneMsg({ kind: "success", text: pick(lang, { ko: "연락처 인증이 완료되었습니다.", en: "Phone verification complete." }) });
    } catch (err) {
      setPhoneStatus("code-sent");
      setPhoneMsg({ kind: "error", text: err instanceof ApiError ? err.message : pick(lang, { ko: "인증번호 검증에 실패했습니다.", en: "Failed to verify the code." }) });
    }
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (phoneStatus !== "verified") { setErrMsg(pick(lang, { ko: "연락처 인증을 먼저 완료해주세요.", en: "Please verify your phone number first." })); return; }
    if (pw !== pwConfirm) { setErrMsg(pick(lang, { ko: "비밀번호가 일치하지 않습니다.", en: "The passwords do not match." })); return; }
    setSubmitting(true);
    setErrMsg("");
    try {
      const tokens = await onchurchAuth.signup({ userId, password: pw, name, phone, marketingConsent: false, churchSlug: slug });
      saveLogin(tokens, slug);
      onDone();
    } catch (err) {
      setErrMsg(err instanceof ApiError ? err.message : pick(lang, { ko: "회원가입에 실패했습니다.", en: "Sign up failed." }));
    } finally {
      setSubmitting(false);
    }
  }

  const canSubmit =
    !!name.trim() && userId.length >= 4 && pw.length >= 8 && pwConfirm.length >= 8 &&
    pw === pwConfirm && phoneStatus === "verified" && agree && !submitting;
  const mmss = `${String(Math.floor(secondsLeft / 60)).padStart(2, "0")}:${String(secondsLeft % 60).padStart(2, "0")}`;

  return (
    <form className="auth-form" onSubmit={onSubmit} noValidate>
      <p style={{ color: "var(--muted)", fontSize: 13, margin: "0 0 8px" }}>
        {pick(lang, { ko: "", en: "Sign up as a member of " })}
        <strong style={{ color: "var(--ink)" }}>{churchName}</strong>
        {pick(lang, { ko: " 성도로 가입합니다.", en: "." })}
      </p>
      <div className="form-row full">
        <label htmlFor="cj-name">{pick(lang, { ko: "이름", en: "Name" })}</label>
        <input id="cj-name" type="text" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} placeholder={pick(lang, { ko: "홍길동", en: "John Doe" })} required />
      </div>
      <div className="form-row full">
        <label htmlFor="cj-id">{pick(lang, { ko: "아이디", en: "ID" })}</label>
        <input id="cj-id" type="text" autoComplete="username" value={userId} onChange={(e) => setUserId(e.target.value)} placeholder={pick(lang, { ko: "영문/숫자 4자 이상", en: "4+ letters/numbers" })} minLength={4} required />
      </div>
      <div className="form-row full">
        <label htmlFor="cj-pw">{pick(lang, { ko: "비밀번호", en: "Password" })}</label>
        <input id="cj-pw" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder={pick(lang, { ko: "8자 이상", en: "8+ characters" })} minLength={8} required />
      </div>
      <div className="form-row full">
        <label htmlFor="cj-pw2">{pick(lang, { ko: "비밀번호 확인", en: "Confirm password" })}</label>
        <input id="cj-pw2" type="password" autoComplete="new-password" value={pwConfirm} onChange={(e) => setPwConfirm(e.target.value)} placeholder={pick(lang, { ko: "비밀번호를 다시 입력해주세요", en: "Re-enter your password" })} minLength={8} required />
        {pwConfirm.length > 0 && pw !== pwConfirm && (
          <span className="form-hint" style={{ color: "oklch(0.55 0.15 28)" }}>{pick(lang, { ko: "비밀번호가 일치하지 않습니다.", en: "The passwords do not match." })}</span>
        )}
      </div>
      <div className="form-row full">
        <label htmlFor="cj-phone">
          {pick(lang, { ko: "연락처", en: "Phone" })}
          {phoneStatus === "verified" && <span style={{ marginLeft: 8, color: "oklch(0.5 0.13 145)", fontWeight: 600 }}>{pick(lang, { ko: "· 인증 완료", en: "· Verified" })}</span>}
        </label>
        <div style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 8 }}>
          <input id="cj-phone" type="tel" inputMode="numeric" autoComplete="tel" value={phone} onChange={(e) => setPhone(formatPhone(e.target.value))} placeholder="010-0000-0000" disabled={phoneStatus === "verified"} required />
          <button type="button" className="btn btn-secondary" onClick={sendCode} disabled={phoneStatus === "verified" || phoneSending || digitsOnly(phone).length < 10} style={{ whiteSpace: "nowrap" }}>
            {phoneSending ? pick(lang, { ko: "발송 중...", en: "Sending..." }) : phoneStatus === "idle" ? pick(lang, { ko: "인증번호 발송", en: "Send code" }) : pick(lang, { ko: "재발송", en: "Resend" })}
          </button>
        </div>
        {(phoneStatus === "code-sent" || phoneStatus === "verifying") && (
          <div style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 8, marginTop: 8 }}>
            <div style={{ position: "relative" }}>
              <input ref={codeInputRef} type="text" inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/[^0-9]/g, "").slice(0, 6))} placeholder={pick(lang, { ko: "6자리 인증번호", en: "6-digit code" })} style={{ paddingRight: 64, width: "100%", letterSpacing: "0.2em" }} />
              <span style={{ position: "absolute", right: 12, top: "50%", transform: "translateY(-50%)", fontFamily: "var(--font-mono)", fontSize: 12, color: secondsLeft <= 30 ? "oklch(0.55 0.15 28)" : "var(--muted)" }}>{mmss}</span>
            </div>
            <button type="button" className="btn btn-primary" onClick={verifyCode} disabled={code.length < 6 || secondsLeft <= 0 || phoneStatus === "verifying"} style={{ whiteSpace: "nowrap" }}>
              {phoneStatus === "verifying" ? pick(lang, { ko: "확인 중...", en: "Verifying..." }) : pick(lang, { ko: "확인", en: "Verify" })}
            </button>
          </div>
        )}
        {phoneMsg && <div className={`phone-msg phone-msg-${phoneMsg.kind}`} style={{ marginTop: 8 }}>{phoneMsg.text}</div>}
      </div>
      <label className="checkbox-row" style={{ cursor: "pointer", justifyContent: "space-between" }}>
        <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
        <span>
          {pick(lang, { ko: "", en: "I agree to the " })}
          <a href="https://everychurch.co.kr/terms" target="_blank" rel="noopener noreferrer" style={{ textDecoration: "underline" }} onClick={(e) => e.stopPropagation()}>
            {pick(lang, { ko: "이용약관", en: "Terms of Service" })}
          </a>{" "}
          ·{" "}
          <a href="https://everychurch.co.kr/privacy" target="_blank" rel="noopener noreferrer" style={{ textDecoration: "underline" }} onClick={(e) => e.stopPropagation()}>
            {pick(lang, { ko: "개인정보 처리방침", en: "Privacy Policy" })}
          </a>
          {pick(lang, { ko: " 동의", en: "" })}
        </span>
      </label>
      <p className="form-hint" style={{ margin: "-4px 0 0" }}>
        {pick(lang, { ko: "가입 시 입력하신 정보는 소속 교회(", en: "The information you provide will be shared with your church (" })}
        <strong>{churchName}</strong>
        {pick(lang, { ko: ")에 제공됩니다.", en: ")." })}
      </p>
      {errMsg && <div className="auth-error">{errMsg}</div>}
      <button type="submit" className="btn btn-primary btn-lg" disabled={!canSubmit} style={{ width: "100%", justifyContent: "center", opacity: canSubmit ? 1 : 0.6 }}>
        {submitting ? pick(lang, { ko: "가입 중...", en: "Signing up..." }) : pick(lang, { ko: "가입하고 시작하기", en: "Sign up and start" })}
      </button>
    </form>
  );
}
