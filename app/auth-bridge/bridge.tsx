"use client";

import { useEffect, useRef } from "react";
import { handoffLogin, runHandoff, type HandoffSite } from "@/lib/auth-handoff";

export function AuthBridge({ site }: { site: HandoffSite }) {
  // 코드와 비밀값은 한 번만 쓸 수 있으므로 개발 모드의 이중 실행에서도 한 번만 처리한다.
  const ran = useRef(false);

  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    runHandoff(site)
      .catch(() => handoffLogin(site))
      .then((url) => window.location.replace(url));
  }, [site]);

  return (
    <main style={{ minHeight: "60vh", display: "grid", placeItems: "center", alignContent: "center", gap: 12, padding: 24 }}>
      <p role="status" style={{ margin: 0 }}>로그인 정보를 확인하고 있습니다…</p>
      <a href={handoffLogin(site)} style={{ fontSize: 14, textDecoration: "underline" }}>화면이 바뀌지 않으면 누르세요</a>
    </main>
  );
}
