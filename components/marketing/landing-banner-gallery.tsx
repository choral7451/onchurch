"use client";

import Image, { type StaticImageData } from "next/image";
import { useEffect, useRef, useState } from "react";

// 랜딩 맨 위 배너. 관리자 홈 배너의 '갤러리' 모양처럼 가운데 한 장, 양옆 배너가 살짝 보이고 5초마다 넘어간다.

const AUTO_ADVANCE_MS = 5000;
const SWIPE_THRESHOLD = 40;

export function LandingBannerGallery({ banners }: { banners: { src: StaticImageData; alt: string }[] }) {
  const total = banners.length;
  const [index, setIndex] = useState(0);
  const paused = useRef(false);
  const touch = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (total < 2) return;
    const tick = window.setInterval(() => {
      if (!paused.current && !document.hidden) setIndex((i) => (i + 1) % total);
    }, AUTO_ADVANCE_MS);
    return () => window.clearInterval(tick);
  }, [total]);

  const goTo = (i: number) => setIndex(((i % total) + total) % total);

  return (
    <div
      className="l3-gal"
      role="region"
      aria-roledescription="carousel"
      aria-label="온교회 소개 배너"
      onMouseEnter={() => { paused.current = true; }}
      onMouseLeave={() => { paused.current = false; }}
      onFocus={() => { paused.current = true; }}
      onBlur={() => { paused.current = false; }}
      onTouchStart={(e) => {
        touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
        paused.current = true;
      }}
      onTouchEnd={(e) => {
        const start = touch.current;
        touch.current = null;
        paused.current = false;
        if (!start) return;
        const dx = e.changedTouches[0].clientX - start.x;
        const dy = e.changedTouches[0].clientY - start.y;
        if (Math.abs(dx) < SWIPE_THRESHOLD || Math.abs(dx) < Math.abs(dy)) return;
        goTo(index + (dx < 0 ? 1 : -1));
      }}
    >
      <div className="l3-gal-track">
        {banners.map((b, i) => {
          let offset = (i - index + total) % total;
          if (offset > total / 2) offset -= total;
          const visible = Math.abs(offset) <= 1;
          return (
            <div
              key={i}
              className="l3-gal-slide"
              aria-hidden={offset !== 0}
              style={{
                transform: `translateX(calc(-50% + ${offset} * (var(--gal-w) + var(--gal-gap))))`,
                opacity: offset === 0 ? 1 : visible ? 0.55 : 0,
                zIndex: offset === 0 ? 2 : visible ? 1 : 0,
                // 반대편으로 넘어가는 배너는 빨리 사라지게 해 가운데를 가로질러 보이지 않게 한다.
                transition: visible ? undefined : "transform 0.6s ease, opacity 0.15s linear",
              }}
              onClick={offset !== 0 && visible ? () => goTo(i) : undefined}
            >
              <Image src={b.src} alt={b.alt} priority={i === 0} sizes="(max-width: 760px) 88vw, 1096px" placeholder="blur" draggable={false} />
            </div>
          );
        })}
        {total > 1 && (
          <>
            <button type="button" className="l3-gal-nav prev" aria-label="이전 배너" onClick={() => goTo(index - 1)}>
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 18 9 12l6-6" /></svg>
            </button>
            <button type="button" className="l3-gal-nav next" aria-label="다음 배너" onClick={() => goTo(index + 1)}>
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6" /></svg>
            </button>
          </>
        )}
      </div>
      {total > 1 && (
        <div className="l3-gal-dots">
          {banners.map((b, i) => (
            <button key={i} type="button" aria-label={`${i + 1}번 배너 보기`} aria-current={i === index || undefined} onClick={() => goTo(i)} />
          ))}
        </div>
      )}
    </div>
  );
}
