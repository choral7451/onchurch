"use client";

import { useState } from "react";

// 주소 복사 버튼(홈 '찾아오시는 길 · 지도 + 정보 카드'). 복사에 실패하면 그대로 둔다.
export function CopyAddressButton({ address, label, done }: { address: string; label: string; done: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="visit-mapcard-btn"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(address);
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1500);
        } catch { /* 클립보드 권한이 없으면 아무것도 하지 않는다 */ }
      }}
    >
      {copied ? done : label}
    </button>
  );
}
