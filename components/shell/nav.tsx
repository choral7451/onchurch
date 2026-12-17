"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Icon } from "@/components/icons";
import { type Brand, type NavItem, isCustomNavId } from "@/lib/types";
import { type Lang, pick, SHELL } from "@/lib/i18n";
import { AUTH_CHANGE_EVENT, isLoggedInForChurch, onchurchChurch } from "@/lib/api-client";
import { handoffToAdminUrl, logoutAdminUrl, markHandoff } from "@/lib/auth-handoff";
import { logout as signOut } from "@/lib/logout";
import { buildAdminUrl } from "@/lib/site-host";
import { decodeDesignPreview, type DesignPreviewSite } from "@/lib/site-design";

type Props = {
  tenant: string;
  brand: Brand;
  nav: NavItem[];
  pathPrefix: string;
  enabledPages?: string[];
  lang?: Lang;
};

export function Nav({ tenant, brand, nav, pathPrefix, enabledPages, lang = "ko" }: Props) {
  const pathname = usePathname();
  const router = useRouter();
  // 관리자 디자인 미리보기에서 저장 전 로고를 미리 보여주기 위한 값(undefined 면 실제 로고).
  const [previewLogo, setPreviewLogo] = useState<string | null | undefined>(undefined);
  const [previewBrandImage, setPreviewBrandImage] = useState<string | null | undefined>(undefined);
  // 관리자 디자인 미리보기의 메뉴 초안(켜진 페이지·자유 페이지 공개). null 이면 실제 값.
  const [previewSite, setPreviewSite] = useState<DesignPreviewSite | null>(null);
  const [open, setOpen] = useState(false);
  // 이 교회(tenant) 사이트에 오너/관리자로 로그인한 경우에만 관리자 페이지 이동 버튼을 노출한다.
  const [isManager, setIsManager] = useState(false);
  // 이 교회에 로그인한 상태면 모바일 메뉴에 마이페이지·로그아웃을 보여준다.
  const [authed, setAuthed] = useState(false);

  const link = (href: string) => (href === "/" ? pathPrefix || "/" : `${pathPrefix}${href}`);
  const base = `/${tenant}`;
  const isActive = (href: string) => {
    if (href === "/") return pathname === base || pathname === `${base}/` || pathname === "/" || pathname === "";
    const target = `${base}${href}`;
    const localTarget = href;
    return (
      pathname === target ||
      pathname.startsWith(`${target}/`) ||
      pathname === localTarget ||
      pathname.startsWith(`${localTarget}/`)
    );
  };

  const pages = previewSite ? previewSite.pages : enabledPages;
  const navForPreview = previewSite && !previewSite.custom ? nav.filter((item) => !isCustomNavId(item.id)) : nav;
  const visibleNav = pages && pages.length > 0
    ? navForPreview.filter((item) => (item.id === "directions" ? !pages.includes("hide:directions") : isCustomNavId(item.id) || pages.includes(item.id)))
    : navForPreview;

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  // 관리자 디자인 미리보기(iframe 또는 ?design= 초안) 안에서는 관리자 페이지 이동·로그아웃이 눌리지 않게 한다.
  // 모양은 그대로 두고, data-preview-block 이 붙은 요소의 클릭만 문서 캡처 단계에서 막는다.
  useEffect(() => {
    const embedded = window.self !== window.top;
    const draft = new URLSearchParams(window.location.search).has("design");
    if (!embedded && !draft) return;
    const block = (e: MouseEvent) => {
      if ((e.target as Element | null)?.closest?.("[data-preview-block]")) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    document.addEventListener("click", block, true);
    // 관리자 콘솔이 보낸 초안을 페이지 새로고침 없이 반영한다(깜빡임·스크롤 초기화 방지).
    // 쿼리만 바꿔 서버 컴포넌트를 다시 그리고, 메뉴처럼 레이아웃 데이터가 바뀐 경우에는 refresh 까지 한다.
    const onMessage = (e: MessageEvent) => {
      if (e.source !== window.parent) return;
      const d = e.data as { type?: unknown; design?: unknown; refresh?: unknown; logo?: unknown; brandImage?: unknown; focus?: unknown } | null;
      if (!d || d.type !== "onchurch:design-preview" || typeof d.design !== "string") return;
      if ("logo" in d) setPreviewLogo(typeof d.logo === "string" && /^https?:\/\//.test(d.logo) ? d.logo : null);
      if ("brandImage" in d) setPreviewBrandImage(typeof d.brandImage === "string" && /^https?:\/\//.test(d.brandImage) ? d.brandImage : null);
      setPreviewSite(decodeDesignPreview(decodeURIComponent(d.design))?.site ?? null);
      router.replace(`${window.location.pathname}?design=${d.design}`, { scroll: false });
      if (d.refresh) router.refresh();
      // 디자인을 바꾼 섹션이 있으면, 새 디자인으로 다시 그려질 때까지 기다렸다가 그 섹션으로 스크롤하고 잠깐 강조한다.
      const f = d.focus as { key?: unknown; variant?: unknown } | null | undefined;
      if (f && typeof f.key === "string" && typeof f.variant === "string") focusSection(f.key, f.variant);
    };
    let focusTimer = 0;
    const focusSection = (key: string, variant: string) => {
      window.clearInterval(focusTimer);
      const started = Date.now();
      focusTimer = window.setInterval(() => {
        const el = document.querySelector<HTMLElement>(`[data-home-section="${CSS.escape(key)}"][data-home-variant="${CSS.escape(variant)}"]`);
        if (!el && Date.now() - started < 6000) return;
        window.clearInterval(focusTimer);
        if (!el) return;
        el.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
        el.classList.remove("home-section-flash");
        void el.offsetWidth; // 같은 섹션을 연달아 바꿔도 강조가 다시 보이도록
        el.classList.add("home-section-flash");
        window.setTimeout(() => el.classList.remove("home-section-flash"), 2200);
      }, 100);
    };
    if (embedded) window.addEventListener("message", onMessage);
    return () => {
      document.removeEventListener("click", block, true);
      window.removeEventListener("message", onMessage);
      window.clearInterval(focusTimer);
    };
  }, [router]);

  // 로그인/로그아웃(같은 탭) 및 다른 탭 변경 시 오너/관리자 여부를 다시 판별.
  // 이 교회(tenant)에서 로그인한 세션일 때만 판별한다 — 다른 교회 오너가 봐도 노출되면 안 됨.
  useEffect(() => {
    let cancelled = false;
    const sync = () => {
      const loggedIn = isLoggedInForChurch(tenant);
      setAuthed(loggedIn);
      if (!loggedIn) {
        setIsManager(false);
        return;
      }
      onchurchChurch
        .getMine()
        .then((res) => {
          if (cancelled) return;
          setIsManager(res?.churchRole === "owner" || res?.churchRole === "admin");
        })
        .catch(() => {
          if (!cancelled) setIsManager(false);
        });
    };
    sync();
    window.addEventListener(AUTH_CHANGE_EVENT, sync);
    const onStorage = (e: StorageEvent) => {
      if (!e.key || e.key.startsWith("onchurch.")) sync();
    };
    window.addEventListener("storage", onStorage);
    return () => {
      cancelled = true;
      window.removeEventListener(AUTH_CHANGE_EVENT, sync);
      window.removeEventListener("storage", onStorage);
    };
  }, [tenant]);

  useEffect(() => {
    if (typeof document === "undefined") return;
    if (open) {
      const prev = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return () => { document.body.style.overflow = prev; };
    }
  }, [open]);

  function logout() {
    setOpen(false);
    void signOut({ next: link("/login"), peer: logoutAdminUrl(tenant, link("/login")) });
  }

  const logoUrl = previewLogo !== undefined ? previewLogo : brand.logoUrl;
  const brandImageUrl = previewBrandImage !== undefined ? previewBrandImage : brand.brandImageUrl;

  return (
    <>
    <nav className="nav">
      <div className="nav-inner">
        <Link
          href={link("/")}
          className={`brand ${brandImageUrl ? "brand-has-image" : ""}`}
          aria-label={brandImageUrl ? brand.name : undefined}
          onClick={() => {
            // 이미 루트 페이지에 있으면 네비게이션이 일어나지 않아 스크롤이 그대로 멈춤 → 맨 위로 올림
            if (isActive("/")) {
              window.scrollTo({ top: 0, behavior: "smooth" });
            }
          }}
        >
          {brandImageUrl ? (
            // 로고+교회 이름이 한 장에 담긴 이미지 — 이름 텍스트를 따로 붙이지 않는다.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={brandImageUrl} alt={brand.name} className="brand-image" />
          ) : (
            <>
              {logoUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={logoUrl} alt="" className="brand-logo" />
              )}
              <div className="brand-text">
                <div className="brand-name">{brand.name}</div>
                <div className="brand-eng">{brand.eng}</div>
              </div>
            </>
          )}
        </Link>
        <div className="nav-links">
          {visibleNav.map((item) => (
            <Link key={item.id} href={link(item.href)} className={`nav-link ${isActive(item.href) ? "active" : ""}`}>
              {item.label}
            </Link>
          ))}
        </div>
        {isManager && (
          <div className="nav-cta">
            <a href={handoffToAdminUrl(tenant) ?? buildAdminUrl()} onClick={() => markHandoff(tenant)} onMouseDown={() => markHandoff(tenant)} className="btn btn-primary" data-preview-block>
              <Icon.gear style={{ width: 16, height: 16 }} />
              {pick(lang, SHELL.adminPage)}
            </a>
          </div>
        )}
        <button
          type="button"
          className="nav-toggle"
          aria-label={pick(lang, SHELL.openMenu)}
          aria-expanded={open}
          onClick={() => setOpen(true)}
        >
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round">
            <path d="M4 7h16M4 12h16M4 17h16" />
          </svg>
        </button>
      </div>
    </nav>

    {open && (
      <>
        <button
          type="button"
          className="nav-overlay"
          aria-label={pick(lang, SHELL.closeMenu)}
          onClick={() => setOpen(false)}
        />
        <aside className="nav-drawer" role="dialog" aria-label={pick(lang, SHELL.mobileMenu)}>
          <header className="nav-drawer-head">
            <span>{pick(lang, SHELL.menu)}</span>
            <button
              type="button"
              className="nav-drawer-close"
              aria-label={pick(lang, SHELL.close)}
              onClick={() => setOpen(false)}
            >
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </header>
          <div className="nav-drawer-links">
            {visibleNav.map((item) => (
              <Link
                key={item.id}
                href={link(item.href)}
                className={`nav-drawer-link ${isActive(item.href) ? "active" : ""}`}
              >
                {item.label}
              </Link>
            ))}
          </div>
          {authed && (
            <div className="nav-drawer-account">
              <Link href={link("/mypage")} className={`nav-drawer-link ${isActive("/mypage") ? "active" : ""}`}>
                {pick(lang, SHELL.myPage)}
              </Link>
              <button type="button" className="nav-drawer-link" data-preview-block onClick={logout}>
                {pick(lang, SHELL.logout)}
              </button>
            </div>
          )}
          {isManager && (
            <div className="nav-drawer-cta">
              <a href={handoffToAdminUrl(tenant) ?? buildAdminUrl()} onClick={() => markHandoff(tenant)} onMouseDown={() => markHandoff(tenant)} className="btn btn-primary" data-preview-block>
                <Icon.gear style={{ width: 16, height: 16 }} />
                {pick(lang, SHELL.adminPage)}
              </a>
            </div>
          )}
        </aside>
      </>
    )}
    </>
  );
}
