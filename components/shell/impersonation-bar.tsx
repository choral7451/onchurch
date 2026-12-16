"use client";

import { useEffect, useState } from "react";
import { AUTH_CHANGE_EVENT, endImpersonation, getImpersonatedChurch } from "@/lib/api-client";

/** 마스터가 교회 대표 계정으로 관리자 페이지에 들어와 있을 때, 그 사실과 마스터로 돌아가는 버튼을 보인다. */
export function ImpersonationBar() {
  const [church, setChurch] = useState<string | null>(null);

  useEffect(() => {
    const sync = () => setChurch(getImpersonatedChurch());
    sync();
    window.addEventListener(AUTH_CHANGE_EVENT, sync);
    return () => window.removeEventListener(AUTH_CHANGE_EVENT, sync);
  }, []);

  if (!church) return null;

  const back = () => {
    window.location.href = endImpersonation() ? "/master" : "/login";
  };

  return (
    <div
      role="status"
      style={{
        position: "fixed", left: 16, bottom: 16, zIndex: 2100, display: "flex", alignItems: "center", gap: 12,
        background: "#111827", color: "#fff", padding: "10px 12px 10px 16px", borderRadius: 12,
        fontSize: 13, fontWeight: 600, boxShadow: "0 8px 24px rgb(0 0 0 / 0.25)", maxWidth: "calc(100vw - 32px)",
      }}
    >
      <span>
        마스터로 <strong style={{ color: "#fcd34d" }}>{church}</strong> 관리 중
        <span style={{ display: "block", fontSize: 11.5, fontWeight: 500, color: "#d1d5db" }}>바꾼 내용은 이 교회에 바로 저장됩니다</span>
      </span>
      <button
        type="button"
        onClick={back}
        style={{ background: "#fff", color: "#111827", border: 0, borderRadius: 8, padding: "7px 12px", fontSize: 12.5, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" }}
      >
        마스터로 돌아가기
      </button>
    </div>
  );
}
