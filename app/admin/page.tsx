import type { Metadata } from "next";
import { SITE_DATA } from "@/lib/site-data";
import { AccountGuard } from "@/components/shell/account-guard";
import { ImpersonationBar } from "@/components/shell/impersonation-bar";
import { AdminApp } from "./admin-app";

export const metadata: Metadata = {
  title: "관리자 콘솔 — 온교회",
  description: "교회 홈페이지 관리자",
};

export default function AdminPage() {
  return (
    <>
      {/* AdminApp 이 요청을 보내기 전에 계정을 고정해야 하므로 먼저 둔다. */}
      <AccountGuard />
      <ImpersonationBar />
      <AdminApp
        initial={{
          slug: "",
          brand: {
            name: "",
            eng: "",
            tagline: "",
            address: "",
            phone: "",
            email: "",
            representative: "",
            businessNo: "",
            logoUrl: null,
            brandImageUrl: null,
          },
          nav: SITE_DATA.nav.filter((n) => n.id !== "home"),
          notices: SITE_DATA.notices,
          noticeCategories: SITE_DATA.noticeCategories,
          events: SITE_DATA.events,
          pastor: SITE_DATA.pastor,
          vision: SITE_DATA.vision,
          history: SITE_DATA.history,
          staff: SITE_DATA.staff,
          transportation: SITE_DATA.transportation,
        }}
      />
    </>
  );
}
