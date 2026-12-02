"use client";

import { useEffect, useState } from "react";
import { AUTH_CHANGE_EVENT, getAccessToken } from "@/lib/api-client";

export function HideWhenAuthed({ children }: { children: React.ReactNode }) {
  const [authed, setAuthed] = useState<boolean | null>(null);

  useEffect(() => {
    const sync = () => setAuthed(!!getAccessToken());
    sync();
    window.addEventListener(AUTH_CHANGE_EVENT, sync);
    return () => window.removeEventListener(AUTH_CHANGE_EVENT, sync);
  }, []);

  if (authed) return null;
  return <>{children}</>;
}
