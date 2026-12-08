"use client";

import { useEffect, useState } from "react";
import { AUTH_CHANGE_EVENT, getAccessToken } from "@/lib/api-client";

// HideWhenAuthed 의 반대: 로그인한 사람에게만 보인다(가입 버튼 자리를 비우지 않도록).
export function ShowWhenAuthed({ children }: { children: React.ReactNode }) {
  const [authed, setAuthed] = useState(false);

  useEffect(() => {
    const sync = () => setAuthed(!!getAccessToken());
    sync();
    window.addEventListener(AUTH_CHANGE_EVENT, sync);
    return () => window.removeEventListener(AUTH_CHANGE_EVENT, sync);
  }, []);

  return authed ? <>{children}</> : null;
}
