"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

// 랜딩 오른쪽 아래 고정 버튼: 위는 무료 시작(가입), 아래는 카카오톡 문의.
// 모바일은 첫 화면의 가입 버튼(.l3-cta)이 보이는 동안 시작 버튼을 숨기고(CSS), 문의는 아이콘만 보인다.
export function ContactSticky() {
  const [atHero, setAtHero] = useState(true);

  useEffect(() => {
    const cta = document.querySelector(".l3-cta");
    if (!cta) { setAtHero(false); return; }
    const io = new IntersectionObserver(([e]) => setAtHero(e.isIntersecting));
    io.observe(cta);
    return () => io.disconnect();
  }, []);

  return (
    <div className={`landing-sticky${atHero ? " at-hero" : ""}`}>
      <Link href="/signup" className="start-sticky" tabIndex={atHero ? -1 : undefined}>
        7일 무료로 시작
      </Link>
      <a
        href="http://pf.kakao.com/_slJXX/chat"
        target="_blank"
        rel="noopener noreferrer"
        className="contact-sticky"
        aria-label="카카오톡 문의하기"
      >
        <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M12 3C6.477 3 2 6.463 2 10.733c0 2.77 1.86 5.198 4.65 6.563-.205.74-.74 2.68-.847 3.096-.132.515.19.508.4.37.165-.11 2.62-1.78 3.68-2.5.69.1 1.4.153 2.117.153 5.523 0 10-3.463 10-7.732C22 6.463 17.523 3 12 3z" />
        </svg>
        <span>문의하기</span>
      </a>
    </div>
  );
}
