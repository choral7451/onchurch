"use client";

import { useEffect } from "react";
import { AUTH_CHANGE_EVENT, getAccessToken, getCurrentUserId, getRefreshToken, getSessionChurch, refreshTokens } from "@/lib/api-client";

const REFRESH_INTERVAL_MS = 1000 * 60 * 20;

// 토큰이 있을 때만 갱신 시도. 실패 처리(401→로그아웃, 일시 오류→유지)는 refreshTokens가 담당.
function tryRefresh(): void {
  if (!getAccessToken() || !getRefreshToken()) return;
  void refreshTokens();
}

// 로그인은 쿠키에 있어 다른 탭이나 같은 루트의 다른 서브도메인에서 바뀌면 이 탭은 알 수 없다(쿠키에는 storage 이벤트가 없다).
function authKey(): string {
  return `${getCurrentUserId() ?? ""}|${getSessionChurch() ?? ""}`;
}

export function AuthBootstrap() {
  useEffect(() => {
    let seen = authKey();
    // 탭으로 돌아왔을 때 로그인이 바뀌었으면 화면들이 다시 읽도록 알린다.
    const check = () => {
      if (authKey() === seen) return;
      seen = authKey();
      window.dispatchEvent(new Event(AUTH_CHANGE_EVENT));
    };
    const onAuthChange = () => {
      seen = authKey();
    };

    tryRefresh();
    const timer = setInterval(tryRefresh, REFRESH_INTERVAL_MS);

    const onVisibility = () => {
      if (document.visibilityState !== "visible") return;
      check();
      tryRefresh();
    };
    // 뒤로 가기로 복원된 화면은 떠날 때의 로그인 상태 그대로다. 그사이 로그아웃·계정 변경이 있었으면 새로 연다.
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted && authKey() !== seen) window.location.reload();
    };
    window.addEventListener(AUTH_CHANGE_EVENT, onAuthChange);
    window.addEventListener("focus", check);
    window.addEventListener("pageshow", onPageShow);
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      clearInterval(timer);
      window.removeEventListener(AUTH_CHANGE_EVENT, onAuthChange);
      window.removeEventListener("focus", check);
      window.removeEventListener("pageshow", onPageShow);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return null;
}
