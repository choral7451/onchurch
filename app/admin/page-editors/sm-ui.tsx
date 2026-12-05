"use client";

/** 성도관리 화면(성도 명부·심방·출석·홈페이지 회원)이 함께 쓰는 작은 조각. 스타일은 globals.css 의 .sm-* */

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

export function SmDetailList({ items }: { items: { label: string; value: React.ReactNode; full?: boolean }[] }) {
  return (
    <dl className="sm-dl">
      {items.map((it) => (
        <div key={it.label} className={it.full ? "full" : undefined}>
          <dt>{it.label}</dt>
          <dd className={it.value ? undefined : "empty"}>{it.value || "—"}</dd>
        </div>
      ))}
    </dl>
  );
}
