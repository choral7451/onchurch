"use client";

import { useEffect, useState } from "react";
import { ACCOUNT_CHANGED_EVENT, isAccountChanged, isSignedOutSincePin, pinAccount } from "@/lib/api-client";

/**
 * 이 화면을 연 계정을 고정하고, 다른 탭에서 계정이 바뀌면 알린다. 바뀐 뒤의 요청은 api-client 가 보내지 않는다.
 * 작성 중인 글을 복사할 수 있도록 자동으로 새로고침하거나 화면을 가리지 않는다.
 * 다른 탭에서 로그아웃했으면 이 탭으로 돌아올 때 로그인 화면으로 보낸다 — 공용 PC 에 관리 화면이 남지 않게.
 */
export function AccountGuard() {
  const [changed, setChanged] = useState(false);

  useEffect(() => {
    const unpin = pinAccount();
    const check = () => {
      if (isSignedOutSincePin()) window.location.replace("/login");
      else setChanged(isAccountChanged());
    };
    window.addEventListener(ACCOUNT_CHANGED_EVENT, check);
    window.addEventListener("focus", check);
    window.addEventListener("pageshow", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      unpin();
      window.removeEventListener(ACCOUNT_CHANGED_EVENT, check);
      window.removeEventListener("focus", check);
      window.removeEventListener("pageshow", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);

  if (!changed) return null;
  return (
    <div
      role="alert"
      style={{
        position: "fixed", top: 0, left: 0, right: 0, zIndex: 10000, padding: "12px 16px",
        display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center", justifyContent: "center",
        background: "#b42318", color: "#fff", fontSize: 14, fontWeight: 600,
      }}
    >
      <span>다른 계정으로 로그인되어 이 화면에서는 저장할 수 없습니다. 작성 중인 내용은 복사해 둔 뒤 새로고침해주세요.</span>
      <button
        type="button"
        onClick={() => window.location.reload()}
        style={{ padding: "6px 12px", borderRadius: 8, border: 0, background: "#fff", color: "#b42318", fontWeight: 700, cursor: "pointer" }}
      >
        새로고침
      </button>
    </div>
  );
}
