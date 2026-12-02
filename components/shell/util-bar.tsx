"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AUTH_CHANGE_EVENT, isLoggedInForChurch, onchurchChurch } from "@/lib/api-client";
import { handoffToAdminUrl, logoutAdminUrl, markHandoff } from "@/lib/auth-handoff";
import { logout as signOut } from "@/lib/logout";
import { buildAdminUrl } from "@/lib/site-host";
import { type Lang, pick, SHELL } from "@/lib/i18n";

type Props = {
  tagline: string;
  pathPrefix: string;
  slug: string;
  lang?: Lang;
};

const menuItemStyle: React.CSSProperties = {
  display: "block",
  padding: "9px 12px",
  borderRadius: 8,
  fontSize: 13,
  color: "var(--ink)",
  background: "transparent",
  border: 0,
  cursor: "pointer",
  textDecoration: "none",
  fontFamily: "inherit",
  whiteSpace: "nowrap",
};

export function UtilBar({ tagline, pathPrefix, slug, lang = "ko" }: Props) {
  const pathname = usePathname();
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const loginHref = `${pathPrefix}/login` || "/login";
  const mypageHref = `${pathPrefix}/mypage` || "/mypage";

  // 로그인/로그아웃(같은 탭), 다른 탭(storage), 페이지 이동 시 모두 로그인 상태를 다시 읽는다.
  // 이 교회(slug)에서 로그인한 세션만 로그인으로 간주한다.
  useEffect(() => {
    const sync = () => setAuthed(isLoggedInForChurch(slug));
    sync();
    window.addEventListener(AUTH_CHANGE_EVENT, sync);
    const onStorage = (e: StorageEvent) => {
      if (!e.key || e.key.startsWith("onchurch.")) sync();
    };
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(AUTH_CHANGE_EVENT, sync);
      window.removeEventListener("storage", onStorage);
    };
  }, [pathname, slug]);

  useEffect(() => {
    if (!authed) { setIsAdmin(false); return; }
    let cancelled = false;
    onchurchChurch
      .getMine()
      .then((res) => { if (!cancelled) setIsAdmin(!!res?.church); })
      .catch(() => { /* 멤버이거나 미인증 — 관리자 아님 */ });
    return () => { cancelled = true; };
  }, [authed]);

  useEffect(() => {
    if (!menuOpen) return;
    const onClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    window.addEventListener("mousedown", onClick);
    return () => window.removeEventListener("mousedown", onClick);
  }, [menuOpen]);

  function logout() {
    setMenuOpen(false);
    void signOut({ next: loginHref, peer: logoutAdminUrl(slug, loginHref) });
  }

  return (
    <div className="utilbar">
      <div className="utilbar-inner">
        <div className="utilbar-left">
          <span>{tagline}</span>
        </div>
        <div className="utilbar-right">
          {authed === null ? null : authed ? (
            <div ref={menuRef} style={{ position: "relative" }}>
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                style={{ background: "transparent", border: 0, color: "inherit", font: "inherit", cursor: "pointer", padding: 0 }}
              >
                {pick(lang, SHELL.myAccount)} ▾
              </button>
              {menuOpen && (
                <div
                  role="menu"
                  style={{
                    position: "absolute", right: 0, top: "calc(100% + 8px)", minWidth: 160,
                    background: "var(--surface)", border: "1px solid var(--line)", borderRadius: 12,
                    boxShadow: "0 12px 32px rgba(0,0,0,0.14)", padding: 6, zIndex: 60, display: "flex", flexDirection: "column",
                  }}
                >
                  {isAdmin && (
                    <a href={handoffToAdminUrl(slug) ?? buildAdminUrl()} onClick={() => markHandoff(slug)} onMouseDown={() => markHandoff(slug)} className="utilbar-menu-item" role="menuitem" data-preview-block style={menuItemStyle}>{pick(lang, SHELL.adminPage)}</a>
                  )}
                  <Link href={mypageHref} className="utilbar-menu-item" role="menuitem" style={menuItemStyle} onClick={() => setMenuOpen(false)}>{pick(lang, SHELL.myPage)}</Link>
                  <button type="button" className="utilbar-menu-item" role="menuitem" data-preview-block style={{ ...menuItemStyle, textAlign: "left", width: "100%" }} onClick={logout}>{pick(lang, SHELL.logout)}</button>
                </div>
              )}
            </div>
          ) : (
            <Link href={loginHref}>{pick(lang, SHELL.login)}</Link>
          )}
        </div>
      </div>
    </div>
  );
}
