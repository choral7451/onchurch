import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { findCustomHost, matchCustomDomain } from "@/lib/custom-domains";
import { HANDOFF_ROOT_HOST } from "@/lib/auth-handoff-hosts";
import { normalizeHostname } from "@/lib/host";
import { AuthBridge } from "./bridge";

export const metadata: Metadata = {
  title: "로그인 확인",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

// 관리자 페이지 ↔ 교회 자체 도메인 로그인 연결(lib/auth-handoff.ts). 두 도메인이 이 페이지를 함께 쓴다.
// 상대 주소는 요청 값이 아니라 등록된 도메인 매핑에서만 정한다.
export default async function AuthBridgePage({ searchParams }: { searchParams: Promise<{ church?: string | string[] }> }) {
  const host = normalizeHostname((await headers()).get("host"));

  if (host === HANDOFF_ROOT_HOST) {
    const { church } = await searchParams;
    const peerHost = typeof church === "string" ? await findCustomHost(church) : null;
    if (typeof church !== "string" || !peerHost) redirect("/admin");
    return <AuthBridge site={{ kind: "root", slug: church, peer: `https://${peerHost}` }} />;
  }

  const custom = await matchCustomDomain(host);
  if (!custom || custom.isAlias) notFound();
  return <AuthBridge site={{ kind: "church", slug: custom.slug, peer: `https://${HANDOFF_ROOT_HOST}` }} />;
}
