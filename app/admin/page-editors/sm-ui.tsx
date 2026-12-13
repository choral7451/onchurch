"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

/** 성도관리 화면(성도 명부·심방·출석·홈페이지 회원)이 함께 쓰는 조각. 스타일은 globals.css 의 .sm-* */

export function SmAvatar({ url, name, size = 36 }: { url: string | null; name: string; size?: number }) {
  return (
    <span className="sm-avatar" style={{ width: size, height: size, fontSize: Math.round(size * 0.4) }} aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {url ? <img src={url} alt="" /> : name.slice(0, 1)}
    </span>
  );
}

export function SmSearch({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <label className="sm-search">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-3.5-3.5" />
      </svg>
      <input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} />
    </label>
  );
}

/** 왼쪽 이름, 오른쪽 값의 두 칸 목록. 값이 없으면 '—'. */
export function SmDetailList({ items }: { items: { label: string; value: React.ReactNode }[] }) {
  return (
    <dl className="sm-dl">
      {items.map((it) => (
        <div key={it.label} style={{ display: "contents" }}>
          <dt>{it.label}</dt>
          <dd className={it.value ? undefined : "empty"}>{it.value || "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

/** 목록을 그대로 둔 채 오른쪽에서 여는 서랍. Esc·바깥 클릭으로 닫힌다. 휴대폰에서는 화면 전체. */
export function SmDrawer({
  open,
  title,
  onClose,
  back,
  footer,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  back?: { label: string; onClick: () => void } | null;
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });
  const panelRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeRef.current();
    };
    window.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panelRef.current?.focus();
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  if (!open || typeof document === "undefined") return null;
  return createPortal(
    <div className="sm-drawer-root">
      <div className="sm-drawer-backdrop" onClick={() => closeRef.current()} />
      <aside ref={panelRef} className="sm-drawer" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}>
        <header className="sm-drawer-head">
          {back && (
            <button type="button" className="sm-drawer-back" onClick={back.onClick}>
              ‹ {back.label}
            </button>
          )}
          <h3>{title}</h3>
          <button type="button" className="sm-icon-btn" aria-label="닫기" onClick={() => closeRef.current()}>
            ×
          </button>
        </header>
        <div className="sm-drawer-body">{children}</div>
        {footer && <footer className="sm-drawer-foot">{footer}</footer>}
      </aside>
    </div>,
    document.body,
  );
}

/** 자주 쓰지 않는 동작을 접어 두는 '⋯' 메뉴. */
export function SmMenu({ label, items }: { label: string; items: { label: string; onClick: () => void; danger?: boolean; disabled?: boolean }[] }) {
  const ref = useRef<HTMLDetailsElement>(null);
  const [open, setOpen] = useState(false);
  // 표 상자(overflow: hidden) 밖으로도 보이게 화면 기준(fixed)으로 띄운다. 아래 자리가 모자라면 위로 연다.
  const [pos, setPos] = useState<React.CSSProperties | undefined>(undefined);

  useEffect(() => {
    if (!open) return;
    const close = () => { if (ref.current) ref.current.open = false; };
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) close();
    };
    document.addEventListener("mousedown", onDown);
    // 띄운 자리가 버튼에서 떨어지지 않게 스크롤·창 크기가 바뀌면 닫는다.
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  function onToggle(e: React.SyntheticEvent<HTMLDetailsElement>) {
    const el = e.currentTarget;
    const r = el.querySelector("summary")?.getBoundingClientRect();
    if (el.open && r) {
      const h = items.length * 38 + 14;
      const right = window.innerWidth - r.right;
      setPos(window.innerHeight - r.bottom < h + 8 && r.top > h + 8
        ? { position: "fixed", top: "auto", bottom: window.innerHeight - r.top + 4, right }
        : { position: "fixed", top: r.bottom + 4, right });
    }
    setOpen(el.open);
  }

  return (
    <details ref={ref} className="sm-menu" onToggle={onToggle} onClick={(e) => e.stopPropagation()}>
      <summary aria-label={label}>⋯</summary>
      <div className="sm-menu-list" role="menu" style={pos}>
        {items.map((it) => (
          <button
            key={it.label}
            type="button"
            role="menuitem"
            className={it.danger ? "danger" : undefined}
            disabled={it.disabled}
            onClick={() => {
              if (ref.current) ref.current.open = false;
              it.onClick();
            }}
          >
            {it.label}
          </button>
        ))}
      </div>
    </details>
  );
}
