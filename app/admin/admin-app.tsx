"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons";
import { AddressPicker } from "@/components/address-picker";
import { ForcePasswordChangeModal } from "@/components/shell/force-password-change";
import type {
  Brand,
  EventItem,
  HistoryItem,
  NavItem,
  Notice,
  Pastor,
  StaffMember,
  Transportation,
  VisionItem,
} from "@/lib/types";
import {
  ApiError,
  clearTokens,
  getImpersonatedChurch,
  saveSessionChurch,
  onchurchChurch,
  onchurchCustomPage,
  type CustomPage,
  onchurchPastor,
  onchurchUser,
  onchurchWorshipService,
  uploadImages,
  type Subscription,
} from "@/lib/api-client";
import { WorshipEditor } from "./page-editors/worship";
import { NoticesEditor } from "./page-editors/notices";
import { ScheduleEditor } from "./page-editors/schedule";
import { AboutEditor } from "./page-editors/about";
import { DirectionsEditor } from "./page-editors/directions";
import { GalleryEditor } from "./page-editors/gallery";
import { CommunityEditor } from "./page-editors/community";
import { MembersEditor } from "./page-editors/members";
import { SaintsEditor } from "./page-editors/saints";
import { VisitationsEditor } from "./page-editors/visitations";
import { FinanceEditor } from "./page-editors/finance";
import { AttendanceEditor } from "./page-editors/attendance";
import { BannersEditor } from "./page-editors/banners";
import { SermonsEditor } from "./page-editors/sermons";
import { HomeOrderEditor } from "./page-editors/home-order";
import { SiteTemplateEditor } from "./page-editors/site-template";
import { HomeDesignEditor } from "./page-editors/home-design";
import { CustomPageEditor } from "./page-editors/custom-page";
import { WorshipPptEditor } from "./page-editors/worship-ppt";
import { ChurchExportPanel } from "./page-editors/church-export";
import { QrCodesBlock } from "./page-editors/qr-codes";
import { handoffToChurchUrl, logoutChurchUrl, markHandoff } from "@/lib/auth-handoff";
import { logout } from "@/lib/logout";
import { QUICK_LINK_DEFS, DEFAULT_QUICK_LINK_KEYS, isCustomLinkReady, type HomeCustomLink } from "@/lib/quick-links";
// import { BulletinEditor } from "./page-editors/bulletin"; // 주보 만들기 - 임시 숨김
import { MODERN_HOME_SECTION_KEYS, normalizeHomeSectionOrder, type HomeSectionKey } from "@/lib/home-sections";
import { DEFAULT_TEMPLATE_ID, resolveTemplateId } from "@/components/templates/meta";
import { normalizeSiteDesign, type DesignPreviewSite, type SiteDesign } from "@/lib/site-design";
import { type Lang, normalizeLang } from "@/lib/i18n";

type Initial = {
  slug: string;
  brand: Brand;
  nav: NavItem[];
  notices: Notice[];
  noticeCategories: string[];
  events: EventItem[];
  pastor: Pastor;
  vision: VisionItem[];
  history: HistoryItem[];
  staff: StaffMember[];
  transportation: Transportation[];
};

type SaveState = "idle" | "saving" | "saved" | "error";

const PREVIEW_ROOTS = ["everychurch.co.kr", "onchurch.kr", "localhost"];

// 태그라인 최대 글자 수. 넘으면 입력은 되지만 저장되지 않고 경고를 보여준다(잘라서 저장하지 않음).
const TAGLINE_MAX = 25;

function buildPreviewUrl(slug: string): string {
  if (typeof window === "undefined") return `/${slug}`;
  const { protocol, host } = window.location;
  const [hostname, port] = host.split(":");
  const portSuffix = port ? `:${port}` : "";
  for (const root of PREVIEW_ROOTS) {
    if (hostname === root || hostname.endsWith(`.${root}`)) {
      return `${protocol}//${slug}.${root}${portSuffix}`;
    }
  }
  return `/${slug}`;
}

const BOARD_DESCRIPTIONS: Record<string, string> = {
  about: "담임목사 인사 · 비전 · 연혁 · 섬김의 사람들",
  worship: "주일/수요/새벽 예배 안내",
  sermons: "설교 영상 · 카테고리 필터",
  notices: "공지사항",
  schedule: "행사 캘린더 · 다가오는 일정",
  departments: "유아부부터 청년부까지 · 소그룹",
  gallery: "사진 갤러리",
  community: "성도 교제 게시판 · 글/사진/영상 · 사후 관리",
  bible: "성경 통독 · QT 가이드",
};

type SectionKey = "home" | "site" | "logo" | "contact" | "directions" | "banners" | "home-order" | "bulletin" | "billing" | "members" | "saints-roster" | "visitations" | "attendance" | "finance" | "worship-ppt" | "export" | "settings" | `page:${string}` | "custom-page";

type NavGroup = "home" | "saints";

// 테스트 교회 전용 3개 영역 사이드바(디자인 · 성도관리 · 결제). 기존 교회는 NavGroup 사이드바 그대로.
// 페이지 내용(설교·공지·앨범…)과 교회 정보는 디자인 화면의 각 줄·'교회 정보' 카드에서 들어간다.
type AreaKey = "design" | "saints" | "finance" | "ppt" | "settings";
// short: 모바일 바텀 네비처럼 좁은 곳에 쓰는 이름(없으면 label).
const AREA_META: { key: AreaKey; label: string; short?: string; icon: keyof typeof Icon }[] = [
  { key: "design", label: "홈페이지", icon: "home" },
  { key: "saints", label: "성도관리", icon: "users" },
  { key: "finance", label: "재정 관리", short: "재정", icon: "ledger" },
  { key: "ppt", label: "주보로 PPT 만들기", short: "주보 PPT", icon: "video" },
  { key: "settings", label: "결제 · 자료", short: "결제", icon: "wallet" },
];
// 영역별 하위 항목(본문 상단 탭 바). 콘텐츠 영역은 페이지 목록(initial.nav)으로 동적 구성한다.
const AREA_ITEMS: Partial<Record<AreaKey, { key: SectionKey; label: string }[]>> = {
  saints: [
    { key: "saints-roster", label: "성도 명부" },
    { key: "visitations", label: "심방 관리" },
    { key: "attendance", label: "출석체크" },
    { key: "members", label: "홈페이지 회원" },
  ],
  finance: [
    { key: "finance", label: "재정 관리" },
  ],
  ppt: [
    { key: "worship-ppt", label: "예배 PPT 만들기" },
  ],
  // 설정 영역은 결제 정보 보기 전용. 기본 정보·연락처는 콘텐츠 영역 탭으로 옮겼다.
  settings: [
    { key: "billing", label: "결제 · 입금 계좌" },
    { key: "export", label: "자료 내려받기" },
  ],
};
const PPT_SEEN_KEY = "onchurch.admin.pptSeen";
const PPT_INTRO_KEY = "onchurch.admin.pptIntroShown";
const PPT_NEW_UNTIL = Date.parse("2027-01-31T15:00:00Z");

/** 알림 기간 안이고 이 브라우저에 기록이 없으면 true (확인·닫기를 하면 키에 "1" 을 남긴다) */
function readPptFlag(key: string): boolean {
  if (typeof window === "undefined" || Date.now() >= PPT_NEW_UNTIL) return false;
  try { return window.localStorage.getItem(key) !== "1"; } catch { return false; }
}

function sectionArea(key: SectionKey): AreaKey {
  if (key === "home" || key === "home-order" || key === "logo") return "design";
  if (key.startsWith("page:") || key === "custom-page" || key === "bulletin" || key === "banners" || key === "site" || key === "contact" || key === "directions") return "design";
  if (key === "saints-roster" || key === "visitations" || key === "attendance" || key === "members") return "saints";
  if (key === "finance") return "finance";
  if (key === "worship-ppt") return "ppt";
  return "settings";
}

// 새로 고침해도 보던 화면을 다시 열도록 탭(sessionStorage)에 기억하는 키와, 되살릴 수 있는 화면들.
const SECTION_KEY = "onchurch.admin.section";
const RESTORABLE_SECTIONS: SectionKey[] = [
  "home", "site", "logo", "contact", "directions", "banners", "home-order", "bulletin", "billing", "members",
  "saints-roster", "visitations", "attendance", "finance", "worship-ppt", "export", "custom-page",
];
function readSavedSection(): SectionKey | null {
  try {
    const v = window.sessionStorage.getItem(SECTION_KEY) as SectionKey | null;
    return v && RESTORABLE_SECTIONS.includes(v) ? v : null;
  } catch {
    return null;
  }
}

// 영역마다 필요한 권한(서버 /churches/me 의 permissions). 결제·자료는 교회 마스터만.
const AREA_PERMISSION: Record<AreaKey, string> = { design: "site", saints: "saints", finance: "finance", ppt: "ppt", settings: "master" };

function formatYMD(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;
}

function daysLeft(iso: string): number {
  const end = new Date(iso);
  if (Number.isNaN(end.getTime())) return 0;
  // 시·분 단위 잔여시간이 올림되지 않도록 달력 날짜(연·월·일)끼리 차이를 센다.
  const endDay = new Date(end.getFullYear(), end.getMonth(), end.getDate());
  const now = new Date();
  const todayDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.max(0, Math.round((endDay.getTime() - todayDay.getTime()) / (24 * 60 * 60 * 1000)));
}

function SubscriptionBadge({ subscription }: { subscription: Subscription | null }) {
  if (!subscription) return null;
  const now = Date.now();
  const paidActive = subscription.paidUntil && new Date(subscription.paidUntil).getTime() > now;
  const trialActive = subscription.freeTrialUntil && new Date(subscription.freeTrialUntil).getTime() > now;

  if (paidActive && subscription.paidUntil) {
    return (
      <div className="admin-sub-badge paid" title="유료 결제 유효 기간">
        <span className="admin-sub-badge-label">유효기간</span>
        <span className="admin-sub-badge-date">~{formatYMD(subscription.paidUntil)}</span>
        <span className="admin-sub-badge-rem">D-{daysLeft(subscription.paidUntil)}</span>
      </div>
    );
  }
  if (trialActive && subscription.freeTrialUntil) {
    return (
      <div className="admin-sub-badge trial" title="무료 체험 유효 기간">
        <span className="admin-sub-badge-label">무료체험</span>
        <span className="admin-sub-badge-date">~{formatYMD(subscription.freeTrialUntil)}</span>
        <span className="admin-sub-badge-rem">D-{daysLeft(subscription.freeTrialUntil)}</span>
      </div>
    );
  }
  if (subscription.freeTrialUntil || subscription.paidUntil) {
    return (
      <div className="admin-sub-badge expired" title="구독 만료">
        <span className="admin-sub-badge-label">만료</span>
        <span className="admin-sub-badge-rem">결제 필요</span>
      </div>
    );
  }
  return null;
}

const PAYMENT_INFO = {
  bank: "국민은행",
  account: "029302-04-342479",
  holder: "임성준",
  monthly: "월 10,000원",
  yearly: "1년 100,000원",
  note: "입금 후 1영업일 이내 적용됩니다.",
};

function PaymentAccountCard() {
  const [copied, setCopied] = useState(false);
  async function copyAccount() {
    try {
      await navigator.clipboard.writeText(PAYMENT_INFO.account);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // 클립보드 미지원 환경 — 무시
    }
  }
  return (
    <div className="payment-account-card">
      <div className="payment-account-head">
        <span className="payment-account-bank">{PAYMENT_INFO.bank}</span>
        <span className="payment-account-holder">예금주 {PAYMENT_INFO.holder}</span>
      </div>
      <div className="payment-account-number-row">
        <span className="payment-account-number">{PAYMENT_INFO.account}</span>
        <button type="button" className="btn btn-secondary" onClick={copyAccount}>
          {copied ? "복사됨 ✓" : "계좌 복사"}
        </button>
      </div>
      <div className="payment-account-plans">
        <div className="payment-account-plan">
          <span className="payment-account-plan-label">월간</span>
          <span className="payment-account-plan-price">{PAYMENT_INFO.monthly}</span>
        </div>
        <div className="payment-account-plan highlight">
          <span className="payment-account-plan-label">연간</span>
          <span className="payment-account-plan-price">{PAYMENT_INFO.yearly}</span>
          <span className="payment-account-plan-badge">2개월 무료</span>
        </div>
      </div>
      <p className="payment-account-note">{PAYMENT_INFO.note}</p>

      <div className="payment-refund">
        <div className="payment-refund-title">환불 정책</div>
        <ul className="payment-refund-list">
          <li>무료 체험 기간에는 요금이 청구되지 않아 환불 대상이 없습니다.</li>
          <li>결제 후 이용을 개시하지 않았다면 전액 환불됩니다.</li>
          <li>이용 개시 후 중도 해지 시 <strong>결제액 − (이용 개월 × 10,000원)</strong>을 환불합니다. 이용을 시작한 달은 1개월로 계산합니다.</li>
          <li>연간 결제(10만원)는 정가 기준 10개월분으로, 10개월 이상 이용 시 환불액은 0원입니다.</li>
        </ul>
        <a href="/terms#refund" target="_blank" rel="noopener noreferrer" className="payment-refund-link">
          환불 정책 자세히 보기 →
        </a>
      </div>
    </div>
  );
}

const DENOMINATION_LOGOS: { url: string; label: string }[] = [
  {
    url: "https://artinfo.s3.ap-northeast-2.amazonaws.com/prod/upload/4637/images/20260514/original/vRdPYqpdur3.1778733691840.png",
    label: "대한예수교장로회(통합)",
  },
  {
    url: "https://artinfo.s3.ap-northeast-2.amazonaws.com/prod/upload/4637/images/20260514/original/OKJGqefGvX-.1778733732780.png",
    label: "대한예수교장로회(합동)",
  },
  {
    url: "https://artinfo.s3.ap-northeast-2.amazonaws.com/prod/upload/4637/images/20260514/original/LoQ8Kn7xb6T.1778733771412.png",
    label: "기독교대한감리회",
  },
  {
    url: "https://artinfo.s3.ap-northeast-2.amazonaws.com/prod/upload/4637/images/20260614/original/NIb1Gb24J3P.1781432921408.png",
    label: "기독교대한성결교회",
  },
  {
    url: "https://artinfo.s3.ap-northeast-2.amazonaws.com/prod/upload/1/images/20261118/original/kOO-vRXR6X9.1795046372054.png",
    label: "예수교대한성결교회",
  },
];

export function AdminApp({ initial }: { initial: Initial }) {
  const router = useRouter();

  // 위저드(임시비밀번호)로 생성된 계정 → 최초 진입 시 비밀번호 변경 강제.
  const [forcePwChange, setForcePwChange] = useState(false);

  const [requestedSection, setActiveSection] = useState<SectionKey>("site");
  // 사이드바 최상위 구분: 홈페이지 / 성도관리
  const [requestedNavGroup, setNavGroup] = useState<NavGroup>("home");
  // 모바일: 메뉴 목록(false) ↔ 상세 화면(true) 전환. 데스크톱은 무시되고 항상 둘 다 노출.
  const [mobileDetail, setMobileDetail] = useState(false);

  // 사이드바 항목 탭 → 해당 섹션 열고 모바일에선 상세 화면으로 진입.
  // 성도 상세에서 심방 행을 누르면 심방 관리로 이동하며 해당 심방 상세를 연다.
  // 그 심방 상세에서 '뒤로'를 누르면 다시 원래 성도 상세로 돌아간다.
  const [visitationFocusId, setVisitationFocusId] = useState<number | null>(null);
  const [visitationReturnSaintId, setVisitationReturnSaintId] = useState<number | null>(null);
  const [saintFocusId, setSaintFocusId] = useState<number | null>(null);

  // 테스트 교회 전용 5개 영역 사이드바에서 현재 펼쳐진 영역. 섹션을 열면 그 섹션의 영역으로 따라간다.
  const [requestedArea, setAreaV2] = useState<AreaKey>("design");
  // 내 권한(마스터·홈페이지·성도관리·재정 관리·주보 PPT). 불러오기 전(null)에는 막지 않는다 — 서버가 다시 막는다.
  const [permissions, setPermissions] = useState<string[] | null>(null);
  const canArea = (area: AreaKey) => !permissions || permissions.includes("master") || permissions.includes(AREA_PERMISSION[area]);
  // 모바일 '설정'(계정·로그아웃)은 누구나
  const canSection = (key: SectionKey) => key === "settings" || canArea(sectionArea(key));
  // 맡지 않은 화면을 고르고 있으면 맡은 첫 화면을 보여 준다
  const fallbackSection: SectionKey = canArea("design")
    ? "home-order"
    : canArea("saints") ? "saints-roster" : canArea("finance") ? "finance" : canArea("ppt") ? "worship-ppt" : "billing";
  const activeSection: SectionKey = canSection(requestedSection) ? requestedSection : fallbackSection;
  const areaV2: AreaKey = canArea(requestedArea) ? requestedArea : sectionArea(activeSection);
  const navGroup: NavGroup = requestedNavGroup === "home" && !canArea("design") && canArea("saints") ? "saints" : requestedNavGroup;
  // 5개 영역 사이드바 접기. 접으면 아이콘만 남고, 마우스를 올리면 본문 위로 원래 폭(240px)만큼 펼쳐진다(CSS). 선택은 브라우저에 기억.
  const SIDE_COLLAPSED_KEY = "onchurch.admin.sideCollapsed";
  // 테스트 교회 모바일 상단바의 더보기(홈페이지·문의·로그아웃) 메뉴.
  const [mobileMenu, setMobileMenu] = useState(false);
  const [sideCollapsed, setSideCollapsed] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    try { return window.localStorage.getItem(SIDE_COLLAPSED_KEY) === "1"; } catch { return false; }
  });
  function toggleSideCollapsed() {
    const next = !sideCollapsed;
    setSideCollapsed(next);
    try { window.localStorage.setItem(SIDE_COLLAPSED_KEY, next ? "1" : "0"); } catch { /* 저장 실패는 무시 */ }
  }

  // 새 기능(주보로 PPT 만들기) 알림 — 이 브라우저에서 PPT 화면을 한 번 열면 NEW 표시를 끄고, 안내 모달은 한 번만 띄운다.
  // 알림 기간(PPT_NEW_UNTIL)이 지나면 둘 다 보이지 않는다.
  const [showPptNew, setShowPptNew] = useState<boolean>(() => readPptFlag(PPT_SEEN_KEY));
  const [pptIntroPending, setPptIntroPending] = useState<boolean>(() => readPptFlag(PPT_INTRO_KEY));
  function markPptSeen() {
    if (!showPptNew) return;
    setShowPptNew(false);
    try { window.localStorage.setItem(PPT_SEEN_KEY, "1"); } catch { /* 저장 실패는 무시 */ }
  }
  function closePptIntro(open: boolean) {
    setPptIntroPending(false);
    try { window.localStorage.setItem(PPT_INTRO_KEY, "1"); } catch { /* 저장 실패는 무시 */ }
    if (open) selectArea("ppt");
  }

  // 지금 보는 화면을 탭에 기억해 두어 새로 고침해도 같은 화면으로 돌아오게 한다.
  // 첫 화면을 정하기 전(교회 정보를 불러오는 중)에는 기록하지 않는다 — 기억해 둔 화면을 덮어쓰지 않도록.
  const sectionRestored = useRef(false);
  useEffect(() => {
    if (!sectionRestored.current) return;
    try { window.sessionStorage.setItem(SECTION_KEY, activeSection); } catch { /* 저장 실패는 무시 */ }
  }, [activeSection]);

  function openSection(key: SectionKey) {
    if (sectionArea(key) === "ppt") markPptSeen();
    setActiveSection(key);
    setAreaV2(sectionArea(key));
    setMobileDetail(true);
  }

  // 5개 영역 사이드바의 영역 탭. 시작 화면은 하위 항목이 없어 바로 열고, 나머지는 첫 항목을 연다.
  function selectArea(area: AreaKey) {
    if ((area === "saints" || area === "finance") && saintsLocked) {
      setModal("payment");
      return;
    }
    if (area === "ppt") markPptSeen();
    setAreaV2(area);
    // 하위 항목은 본문 상단 탭 바에 있으므로 모바일도 바로 본문으로 들어간다.
    setMobileDetail(true);
    const first: Record<AreaKey, SectionKey> = { design: "home-order", saints: "saints-roster", finance: "finance", ppt: "worship-ppt", settings: "billing" };
    setActiveSection(first[area]);
  }

  function selectNavGroup(group: NavGroup) {
    // 성도관리는 무료 체험 중이거나 결제된 교회만 이용 가능 — 아니면 결제 안내 모달.
    if (group === "saints" && saintsLocked) {
      setModal("payment");
      return;
    }
    setNavGroup(group);
    setMobileDetail(false); // 그룹 전환 시 모바일은 메뉴 목록부터 보여준다.
    if (group === "saints") setActiveSection("saints-roster");
    else setActiveSection("site");
  }

  // 모바일 바텀 네비 탭 시 스크롤을 맨 위로 올린다.
  function scrollToTop() {
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
  }

  const [slug, setSlug] = useState(initial.slug);
  const [name, setName] = useState(initial.brand.name);
  const [eng, setEng] = useState(initial.brand.eng);
  const [tagline, setTagline] = useState(initial.brand.tagline);
  // 마지막으로 저장된 태그라인. 입력값이 글자 수를 넘은 상태에서 다른 설정이 자동 저장돼도 넘친 값이 저장되지 않게 이 값을 보낸다.
  const [savedTagline, setSavedTagline] = useState(initial.brand.tagline);
  const [phone, setPhone] = useState(initial.brand.phone);
  const [email, setEmail] = useState(initial.brand.email);
  const [address, setAddress] = useState(initial.brand.address);
  const [youtubeUrl, setYoutubeUrl] = useState<string | null>(null);
  const [instagramUrl, setInstagramUrl] = useState<string | null>(null);
  const [liveUrl, setLiveUrl] = useState<string | null>(null);
  const [isLive, setIsLive] = useState(false);
  const [liveSaving, setLiveSaving] = useState(false);
  // 공개 사이트 고정 UI 문구 언어(ko/en). 관리자 콘솔 자체는 항상 한국어.
  const [siteLang, setSiteLang] = useState<Lang>("ko");

  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [logoUploading, setLogoUploading] = useState(false);
  const [logoErr, setLogoErr] = useState<string>("");
  const fileRef = useRef<HTMLInputElement>(null);
  // 로고+교회 이름이 한 장에 담긴 가로형 이미지. 있으면 공개 사이트 상단 메뉴에서 로고·이름 텍스트 대신 이것만 보인다.
  const [brandImage, setBrandImage] = useState<string | null>(null);
  const [savedBrandImage, setSavedBrandImage] = useState<string | null>(null);
  const [brandUploading, setBrandUploading] = useState(false);
  const [brandErr, setBrandErr] = useState<string>("");

  const ABOUT_SUB_KEYS = ["about-vision", "about-history", "about-staff"] as const;

  const [boards, setBoards] = useState<Record<string, boolean>>(
    () => {
      // 새 교회는 온오프 선택 페이지를 모두 ON으로 시작한다(첫 저장 시 전부 노출).
      const base = Object.fromEntries(initial.nav.map((n) => [n.id, true]));
      base["about"] = true;
      base["worship"] = true;
      base["directions"] = true;
      // 비전·연혁·섬김의 사람들도 새 교회는 기본 공개로 시작한다(첫 저장 시 함께 노출).
      for (const k of ABOUT_SUB_KEYS) base[k] = true;
      return base;
    },
  );

  // 템플릿마다 홈 섹션 구성이 다르다(classic만 소식·갤러리 보유). 마스터도 바꿀 수 있고 여기서도 바꾼다.
  const [siteTemplate, setSiteTemplate] = useState<string>(DEFAULT_TEMPLATE_ID);
  const [templateSaving, setTemplateSaving] = useState(false);
  // 새 관리자 화면(디자인·콘텐츠·성도관리·결제)을 모든 교회에 쓴다 (2026-11-23 전체 적용).
  // 원래 테스트 교회(소유자 is_test)에만 열던 분기라, 기존 화면 코드는 isTest 가 false 인 쪽에 남아 있다.
  const isTest = true;
  const [siteDesign, setSiteDesign] = useState<SiteDesign | null>(null);
  const [designSaving, setDesignSaving] = useState(false);
  // 메뉴 구성(페이지 온오프)이 서버에 저장될 때마다 올려 디자인 미리보기를 새로 불러오게 한다.
  const [previewRev, setPreviewRev] = useState(0);
  // 서버에 저장된 로고. 디자인 화면의 작은 로고 카드가 '저장' 버튼을 바뀐 경우에만 보여주는 데 쓴다.
  const [savedLogo, setSavedLogo] = useState<string | null>(null);
  // 교회가 직접 꾸미는 자유 페이지. 한 교회에 하나이며, 없으면 아직 저장하지 않은 상태다.
  const [customPage, setCustomPage] = useState<CustomPage | null>(null);
  const [homeSectionOrder, setHomeSectionOrder] = useState<HomeSectionKey[]>(() => normalizeHomeSectionOrder([]));
  const [homeQuickLinks, setHomeQuickLinks] = useState<string[]>([]);
  const [quickLimitMsg, setQuickLimitMsg] = useState("");
  // 테스트 교회 디자인 화면: 섹션 목록의 '빠른 이동' 설정을 모달로 연다.
  const [quickModal, setQuickModal] = useState(false);
  // 빠른 이동 설정 모달 안에서 편집하는 유튜브·인스타그램 주소 초안(테스트 교회).
  const [extDraft, setExtDraft] = useState<{ youtube: string; instagram: string }>({ youtube: "", instagram: "" });
  // 테스트 교회 디자인 화면: '교회 소개' 줄의 세부 항목(비전·연혁·섬김의 사람들) 설정 모달.
  const [aboutModal, setAboutModal] = useState(false);
  const areaMeta = AREA_META.filter((a) => canArea(a.key));
  // 홈 바로가기 커스텀 항목(제목·설명·이동 주소). 서버 저장값과 편집 중인 초안을 분리해 둔다.
  const [homeCustomLink, setHomeCustomLink] = useState<HomeCustomLink | null>(null);
  // 테스트 교회 디자인 화면의 초안: 메뉴 켜기/끄기·빠른 이동·자유 페이지 공개를 바로 저장하지 않고 모았다가
  // '홈페이지에 적용'에서 디자인과 함께 저장한다. null 이면 저장된 값과 같다(초안 없음).
  const [boardsDraft, setBoardsDraft] = useState<Record<string, boolean> | null>(null);
  const [quickDraft, setQuickDraft] = useState<DesignPreviewSite["quick"] | null>(null);
  const [customActiveDraft, setCustomActiveDraft] = useState<boolean | null>(null);
  const [customDraft, setCustomDraft] = useState<HomeCustomLink>({ title: "", desc: "", url: "" });
  const [customSaveMsg, setCustomSaveMsg] = useState("");

  const [notices, setNotices] = useState<Notice[]>(initial.notices);
  const [noticeCategories, setNoticeCategories] = useState<string[]>(initial.noticeCategories);
  const [events, setEvents] = useState<EventItem[]>(initial.events);

  const [pastor, setPastor] = useState<Pastor>(initial.pastor);
  const [vision, setVision] = useState<VisionItem[]>(initial.vision);
  const [history, setHistory] = useState<HistoryItem[]>(initial.history);
  const [staff, setStaff] = useState<StaffMember[]>(initial.staff);

  const [save, setSave] = useState<SaveState>("idle");
  const [saveMsg, setSaveMsg] = useState<string>("");
  const [saveToast, setSaveToast] = useState<string>("");
  // 홈페이지 버튼: 사이트 운영 OFF일 때 안내 토스트
  const [publishHint, setPublishHint] = useState<string>("");
  const [loaded, setLoaded] = useState(false);

  const [isPublished, setIsPublished] = useState(false);
  const [churchExistsOnServer, setChurchExistsOnServer] = useState(false);
  const [slugLocked, setSlugLocked] = useState(false);
  const [subscription, setSubscription] = useState<Subscription | null>(null);
  const [publishLoading, setPublishLoading] = useState(false);
  const [modal, setModal] = useState<null | "required" | "payment">(null);

  // 모달이 열려 있는 동안 배경 페이지 스크롤을 잠근다(스크롤은 모달 내부에서만).
  useEffect(() => {
    if (!modal) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [modal]);

  // 성도관리(성도 명부·심방·출석·홈페이지 회원)는 무료 체험 중이거나 결제된 교회만 접근 가능.
  const saintsLocked = !subscription?.isActive;
  const inSaintsSection =
    activeSection === "saints-roster" ||
    activeSection === "visitations" ||
    activeSection === "attendance" ||
    activeSection === "finance" ||
    activeSection === "members";

  const [aboutFilled, setAboutFilled] = useState(false);
  const [worshipFilled, setWorshipFilled] = useState(false);

  // 필수 완료 표시는 '저장된 값' 기준으로 한다(입력 중에는 변하지 않음).
  const [savedRequired, setSavedRequired] = useState({ slug: "", name: "", phone: "", email: "", address: "" });
  // 교회가 연결한 자체 도메인(마스터가 설정, 여기서는 읽기만). QR 에 넣을 주소를 정할 때 쓴다.
  const [customDomain, setCustomDomain] = useState<string | null>(null);

  async function refreshRequiredStatus() {
    try {
      const [pastorRes, services, churchRes] = await Promise.all([
        onchurchPastor.getMine().catch(() => ({ pastor: null })),
        onchurchWorshipService.listMine().catch(() => []),
        onchurchChurch.getMine().catch(() => null),
      ]);
      setAboutFilled(!!pastorRes?.pastor?.name?.trim());
      setWorshipFilled((services?.length ?? 0) > 0);
      if (churchRes?.church) setIsPublished(churchRes.church.isPublished);
      if (churchRes?.subscription) setSubscription(churchRes.subscription);
    } catch {
      // ignore — pill will just stay incomplete
    }
  }

  useEffect(() => {
    void refreshRequiredStatus();
  }, []);

  // 최초 진입 시 임시비밀번호 계정이면 비밀번호 변경을 강제한다.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const profile = await onchurchUser.getMe();
        // 마스터가 대표 계정으로 들어온 때는 대표의 비밀번호를 바꾸게 하지 않는다
        if (!cancelled && profile.mustChangePassword && !getImpersonatedChurch()) setForcePwChange(true);
      } catch {
        /* 조회 실패 시 강제하지 않음 */
      }
    })();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await onchurchChurch.getMine();
        if (cancelled) return;
        setPermissions(res?.permissions ?? null);
        // 교회를 소유하지 않은 순수 성도(MEMBER)는 관리 콘솔 접근 불가.
        // (교회 소유자는 role과 무관하게 허용 — 기존 데이터 보호)
        if (!res?.church) {
          try {
            const profile = await onchurchUser.getMe();
            if (cancelled) return;
            // 마스터는 교회가 없어도 관리 콘솔에 접근할 수 있다.
            if (profile.role !== "admin" && profile.role !== "master") {
              alert("교회 관리자 계정만 접근할 수 있습니다.");
              router.push("/");
              return;
            }
          } catch {
            /* 프로필 조회 실패 시 일단 통과 (아래 로직에서 처리) */
          }
        }
        if (res?.church) {
          const c = res.church;
          setSlug(c.slug);
          setCustomDomain(c.customDomain ?? null);
          // 관리자 로그인은 성도 세션(sessionChurch)을 따로 만들지 않아, 자기 교회 홈을 열면
          // 로그아웃처럼 보였다. 콘솔이 자기 교회를 로드하면 세션을 그 교회로 기록해 동일 로그인으로 인식시킨다.
          if (c.slug) saveSessionChurch(c.slug);
          if (c.slug) setSlugLocked(true);
          setName(c.name);
          setEng(c.eng ?? "");
          setTagline(c.tagline ?? "");
          setSavedTagline(c.tagline ?? "");
          setPhone(c.phone ?? "");
          setEmail(c.email ?? "");
          setAddress(c.address ?? "");
          setSiteLang(normalizeLang(c.siteLang));
          setSavedRequired({
            slug: c.slug ?? "",
            name: c.name ?? "",
            phone: c.phone ?? "",
            email: c.email ?? "",
            address: c.address ?? "",
          });
          if (c.logoUrl) setLogoPreview(c.logoUrl);
          setSavedLogo(c.logoUrl ?? null);
          setBrandImage(c.brandImageUrl ?? null);
          setSavedBrandImage(c.brandImageUrl ?? null);
          setYoutubeUrl(c.youtubeUrl ?? null);
          setInstagramUrl(c.instagramUrl ?? null);
          setHomeQuickLinks(c.homeQuickLinks ?? []);
          setHomeCustomLink(c.homeCustomLink ?? null);
          setCustomDraft(c.homeCustomLink ?? { title: "", desc: "", url: "" });
          setLiveUrl(c.liveUrl ?? null);
          setIsLive(c.isLive ?? false);
          if (c.enabledPages?.length) {
            const next: Record<string, boolean> = {};
            for (const n of initial.nav) next[n.id] = c.enabledPages.includes(n.id);
            // 교회 소개·예배 안내도 메뉴 구성에서 켜고 끌 수 있다(저장값 그대로).
            next["about"] = c.enabledPages.includes("about");
            next["worship"] = c.enabledPages.includes("worship");
            next["directions"] = true;
            // 테스트 교회 디자인 화면에서 끌 수 있는 항목(기본 표시). 끈 것만 hide:* 로 저장된다.
            // hide:directions 는 '찾아오시는 길' 메뉴, hide:<홈 섹션> 은 홈에서만 숨긴 섹션.
            for (const k of ["hide:directions", ...MODERN_HOME_SECTION_KEYS.map((key) => `hide:${key}`)]) next[k] = c.enabledPages.includes(k);
            for (const k of ABOUT_SUB_KEYS) next[k] = c.enabledPages.includes(k);
            setBoards(next);
          }
          const template = resolveTemplateId(c.siteTemplate);
          setSiteTemplate(template);
          // 디자인 화면은 두 템플릿 섹션의 합집합(모던 목록)으로 순서를 다루므로 테스트 교회는 그 기준으로 정규화한다.
          setHomeSectionOrder(normalizeHomeSectionOrder(c.homeSectionOrder ?? [], "modern"));
          setSiteDesign(normalizeSiteDesign(c.siteDesign));
          setIsPublished(c.isPublished);
          setChurchExistsOnServer(true);
        }
        if (res?.subscription) setSubscription(res.subscription);
        // 테스트 교회는 디자인 화면으로 시작한다. 새로 고침 전 보던 화면이 있으면 그 화면을 다시 연다.
        const saved = readSavedSection();
        setActiveSection(saved ?? "home-order");
        if (saved) setAreaV2(sectionArea(saved));
        sectionRestored.current = true;
      } catch (err) {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 401) {
          clearTokens();
          router.push("/login");
        }
      } finally {
        if (!cancelled) setLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [initial.nav, router]);

  const previewSlug = slug || initial.slug;
  const [previewHref, setPreviewHref] = useState(`/${previewSlug}`);
  useEffect(() => {
    // 자체 도메인은 로그인 쿠키를 함께 쓸 수 없어 로그인을 이어 주는 주소로 연다.
    setPreviewHref(handoffToChurchUrl(customDomain) ?? buildPreviewUrl(previewSlug));
  }, [previewSlug, customDomain]);

  const [slugCheck, setSlugCheck] = useState<"idle" | "checking" | "available" | "taken">("idle");
  const trimmedSlug = slug.trim();
  // 저장된 값 기준 — 입력만 하고 저장하지 않으면 체크가 켜지지 않는다.
  const taglineOver = tagline.length > TAGLINE_MAX;
  const taglineForSave = (taglineOver ? savedTagline : tagline) || null;
  const siteRequiredFilled = !!savedRequired.slug.trim() && !!savedRequired.name.trim();
  const contactRequiredFilled = !!savedRequired.phone.trim() && !!savedRequired.email.trim() && !!savedRequired.address.trim();
  // 테스트 교회는 교회 소개·예배 안내를 메뉴에서 끌 수 있어 필수가 아니다(서버도 같은 규칙).
  const aboutOk = isTest || aboutFilled;
  const worshipOk = isTest || worshipFilled;
  const allRequiredFilled = siteRequiredFilled && contactRequiredFilled && aboutOk && worshipOk;

  // 새 기능 안내 모달은 홈페이지 필수 설정을 마친 교회에만 띄운다(갓 가입한 교회는 설정부터 하도록).
  const pptIntro = pptIntroPending && showPptNew && loaded && allRequiredFilled && !modal && areaV2 !== "ppt";

  // 사이트 공개에 꼭 필요한 단계(기존 교회 4단계, 테스트 교회 2단계) — 필수 미완료 안내·배지에 사용.
  const requiredSteps: { label: string; desc: string; done: boolean; target: SectionKey }[] = [
    { label: "기본 정보", desc: "서브도메인 · 교회 이름", done: siteRequiredFilled, target: "site" },
    { label: "연락처", desc: "전화 · 이메일 · 주소", done: contactRequiredFilled, target: "contact" },
    ...(isTest
      ? []
      : [
          { label: "담임목사", desc: "담임목사 성함을 입력해주세요", done: aboutFilled, target: "page:about" as SectionKey },
          { label: "예배 안내", desc: "교회 예배시간을 등록해주세요", done: worshipFilled, target: "page:worship" as SectionKey },
        ]),
  ];
  const requiredDoneCount = requiredSteps.filter((s) => s.done).length;
  const requiredTotal = requiredSteps.length;

  useEffect(() => {
    if (!loaded) return;
    if (slugLocked) {
      // 이미 발급된 서브도메인은 변경 불가하므로 중복확인이 불필요하다.
      // (관리자는 교회 소유자가 아니라 check-slug 가 'taken' 으로 떠 저장이 막히던 문제 방지)
      setSlugCheck("available");
      return;
    }
    if (!trimmedSlug) {
      setSlugCheck("idle");
      return;
    }
    let cancelled = false;
    setSlugCheck("checking");
    const t = setTimeout(async () => {
      try {
        const res = await onchurchChurch.checkSlug(trimmedSlug);
        if (cancelled) return;
        setSlugCheck(res.available ? "available" : "taken");
      } catch {
        if (!cancelled) setSlugCheck("idle");
      }
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [trimmedSlug, loaded, slugLocked]);

  function onPickFile() {
    fileRef.current?.click();
  }

  async function onFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setLogoErr("이미지 파일만 업로드할 수 있습니다.");
      if (fileRef.current) fileRef.current.value = "";
      return;
    }
    setLogoErr("");
    setLogoUploading(true);
    try {
      const [uploaded] = await uploadImages([file]);
      if (uploaded?.url) setLogoPreview(uploaded.url);
    } catch (err) {
      setLogoErr(err instanceof ApiError ? err.message : "로고 업로드에 실패했습니다.");
    } finally {
      setLogoUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function onBrandFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setBrandErr("이미지 파일만 업로드할 수 있습니다.");
      input.value = "";
      return;
    }
    setBrandErr("");
    setBrandUploading(true);
    try {
      const [uploaded] = await uploadImages([file]);
      if (uploaded?.url) setBrandImage(uploaded.url);
    } catch (err) {
      setBrandErr(err instanceof ApiError ? err.message : "이미지 업로드에 실패했습니다.");
    } finally {
      setBrandUploading(false);
      input.value = "";
    }
  }

  function clearBrandImage() {
    setBrandImage(null);
    setBrandErr("");
  }

  function clearLogo() {
    setLogoPreview(null);
    setLogoErr("");
    if (fileRef.current) fileRef.current.value = "";
  }

  async function persistEnabledPages(nextBoards: Record<string, boolean>) {
    if (!churchExistsOnServer || !slug.trim() || !name.trim()) return;
    const enabledPages = Object.entries(nextBoards).filter(([, on]) => on).map(([id]) => id);
    try {
      await onchurchChurch.upsertMine({
        slug,
        name,
        siteLang,
        eng: eng || null,
        tagline: taglineForSave,
        phone: phone || null,
        email: email || null,
        address: address || null,
        representative: null,
        businessNo: null,
        logoUrl: logoPreview || null,
        youtubeUrl: youtubeUrl?.trim() || null,
        instagramUrl: instagramUrl?.trim() || null,
        liveUrl: liveUrl?.trim() || null,
        isLive,
        enabledPages,
        homeQuickLinks,
        homeCustomLink,
        homeSectionOrder,
      });
      setPreviewRev((n) => n + 1);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        clearTokens();
        router.push("/login");
      }
      // 다른 오류는 조용히 무시 — 다음 명시적 저장 시 재시도
    }
  }

  // 라이브 방송 설정(라이브 영상 URL + ON/OFF) 저장. 말씀 섹션에서 사용.
  async function persistLive(nextLiveUrl: string | null, nextIsLive: boolean) {
    setLiveUrl(nextLiveUrl);
    setIsLive(nextIsLive);
    if (!churchExistsOnServer || !slug.trim() || !name.trim()) {
      setSaveMsg("먼저 교회 기본 정보를 저장해주세요.");
      return;
    }
    const enabledPages = Object.entries(boards).filter(([, on]) => on).map(([id]) => id);
    setLiveSaving(true);
    try {
      await onchurchChurch.upsertMine({
        slug,
        name,
        siteLang,
        eng: eng || null,
        tagline: taglineForSave,
        phone: phone || null,
        email: email || null,
        address: address || null,
        representative: null,
        businessNo: null,
        logoUrl: logoPreview || null,
        youtubeUrl: youtubeUrl?.trim() || null,
        instagramUrl: instagramUrl?.trim() || null,
        liveUrl: nextLiveUrl?.trim() || null,
        isLive: nextIsLive,
        enabledPages,
        homeQuickLinks,
        homeCustomLink,
        homeSectionOrder,
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        clearTokens();
        router.push("/login");
      }
    } finally {
      setLiveSaving(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { pages } = await onchurchCustomPage.listMine();
        if (!cancelled) setCustomPage(pages?.[0] ?? null);
      } catch {
        // 못 받아도 나머지 관리 기능은 그대로 쓸 수 있게 조용히 넘어간다.
      }
    })();
    return () => { cancelled = true; };
  }, []);

  // 사이드바 토글 — 본문은 그대로 두고 공개 사이트 노출 여부만 바꾼다.
  // 아직 저장하지 않았으면 켤 내용이 없으므로 편집 화면으로 안내한다.
  async function toggleCustomPage() {
    if (!customPage) {
      openSection("custom-page");
      return;
    }
    const next = !customPage.isActive;
    setCustomPage({ ...customPage, isActive: next });
    try {
      await onchurchCustomPage.setActive(customPage.id, next);
      setPreviewRev((n) => n + 1);
    } catch (err) {
      // 실패하면 화면을 되돌린다(서버 값이 진실).
      setCustomPage({ ...customPage, isActive: !next });
      if (err instanceof ApiError && err.status === 401) {
        clearTokens();
        router.push("/login");
      }
    }
  }

  async function persistSiteTemplate(next: string) {
    if (next === siteTemplate || templateSaving) return;
    const prev = siteTemplate;
    // 템플릿마다 홈 섹션 목록이 다르므로 순서도 새 템플릿 기준으로 다시 정규화한다.
    setSiteTemplate(next);
    setHomeSectionOrder((order) => normalizeHomeSectionOrder(order, next));
    if (!churchExistsOnServer) return;
    setTemplateSaving(true);
    try {
      await onchurchChurch.updateSiteTemplate(next);
    } catch (err) {
      // 실패하면 화면을 원래 템플릿으로 되돌린다(서버 값이 진실).
      setSiteTemplate(prev);
      setHomeSectionOrder((order) => normalizeHomeSectionOrder(order, prev));
      if (err instanceof ApiError && err.status === 401) {
        clearTokens();
        router.push("/login");
      }
    } finally {
      setTemplateSaving(false);
    }
  }

  // 디자인 화면의 '홈페이지에 적용': 섹션별 디자인·색을 저장하고, 순서가 바뀌었으면 순서도 함께 저장한다.
  async function applySiteDesign(next: SiteDesign | null, nextOrder: HomeSectionKey[]) {
    if (!churchExistsOnServer || designSaving) return;
    setDesignSaving(true);
    try {
      const church = await onchurchChurch.updateSiteDesign(next);
      setSiteDesign(normalizeSiteDesign(church.siteDesign));
      // 순서·로고·메뉴 켜기/끄기·빠른 이동 초안은 교회 정보 저장 한 번으로 함께 저장한다.
      const orderChanged = nextOrder.join() !== homeSectionOrder.join();
      if (orderChanged || logoDirty || menuDirty || quickDirty) {
        await onchurchChurch.upsertMine({
          slug,
          name,
          siteLang,
          eng: eng || null,
          tagline: taglineForSave,
          phone: phone || null,
          email: email || null,
          address: address || null,
          representative: null,
          businessNo: null,
          logoUrl: logoPreview || null,
          brandImageUrl: brandImage || null,
          youtubeUrl: dQuick.youtube?.trim() || null,
          instagramUrl: dQuick.instagram?.trim() || null,
          liveUrl: liveUrl?.trim() || null,
          isLive,
          enabledPages: Object.entries(dBoards).filter(([, on]) => on).map(([id]) => id),
          homeQuickLinks: dQuick.keys,
          homeCustomLink: dQuick.custom,
          homeSectionOrder: nextOrder,
        });
        setHomeSectionOrder(nextOrder);
        setSavedLogo(logoPreview || null);
        setSavedBrandImage(brandImage || null);
        setBoards(dBoards);
        setHomeQuickLinks(dQuick.keys);
        setHomeCustomLink(dQuick.custom);
        setYoutubeUrl(dQuick.youtube);
        setInstagramUrl(dQuick.instagram);
        setBoardsDraft(null);
        setQuickDraft(null);
      }
      if (customDirty && customPage) {
        const updated = await onchurchCustomPage.setActive(customPage.id, dCustomActive);
        setCustomPage(updated ?? { ...customPage, isActive: dCustomActive });
        setCustomActiveDraft(null);
      }
      setPreviewRev((n) => n + 1);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        clearTokens();
        router.push("/login");
      }
    } finally {
      setDesignSaving(false);
    }
  }

  async function persistHomeSectionOrder(nextOrder: HomeSectionKey[]) {
    setHomeSectionOrder(nextOrder);
    if (!churchExistsOnServer || !slug.trim() || !name.trim()) return;
    const enabledPages = Object.entries(boards).filter(([, on]) => on).map(([id]) => id);
    try {
      await onchurchChurch.upsertMine({
        slug,
        name,
        siteLang,
        eng: eng || null,
        tagline: taglineForSave,
        phone: phone || null,
        email: email || null,
        address: address || null,
        representative: null,
        businessNo: null,
        logoUrl: logoPreview || null,
        youtubeUrl: youtubeUrl?.trim() || null,
        instagramUrl: instagramUrl?.trim() || null,
        liveUrl: liveUrl?.trim() || null,
        isLive,
        enabledPages,
        homeQuickLinks,
        homeCustomLink,
        homeSectionOrder: nextOrder,
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        clearTokens();
        router.push("/login");
      }
    }
  }

  async function persistHomeQuickLinks(
    nextKeys: string[],
    nextCustom: HomeCustomLink | null = homeCustomLink,
    // 빠른 이동 설정에서 유튜브·인스타그램 주소를 함께 바꿀 때만 넘긴다.
    urls: { youtube?: string | null; instagram?: string | null } = {},
  ) {
    const nextYoutube = "youtube" in urls ? urls.youtube ?? null : youtubeUrl;
    const nextInstagram = "instagram" in urls ? urls.instagram ?? null : instagramUrl;
    setHomeQuickLinks(nextKeys);
    setHomeCustomLink(nextCustom);
    if ("youtube" in urls) setYoutubeUrl(nextYoutube);
    if ("instagram" in urls) setInstagramUrl(nextInstagram);
    if (!churchExistsOnServer || !slug.trim() || !name.trim()) return;
    const enabledPages = Object.entries(boards).filter(([, on]) => on).map(([id]) => id);
    try {
      await onchurchChurch.upsertMine({
        slug,
        name,
        siteLang,
        eng: eng || null,
        tagline: taglineForSave,
        phone: phone || null,
        email: email || null,
        address: address || null,
        representative: null,
        businessNo: null,
        logoUrl: logoPreview || null,
        youtubeUrl: nextYoutube?.trim() || null,
        instagramUrl: nextInstagram?.trim() || null,
        liveUrl: liveUrl?.trim() || null,
        isLive,
        enabledPages,
        homeQuickLinks: nextKeys,
        homeCustomLink: nextCustom,
        homeSectionOrder,
      });
      setPreviewRev((n) => n + 1);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        clearTokens();
        router.push("/login");
      }
    }
  }

  // 페이지를 끄면, 그 페이지를 가리키던 홈 바로가기를 빼고
  // 대신 켜져 있는 다른 페이지 하나를 자동으로 채운 뒤 관리자에게 알린다.
  function syncQuickLinksAfterPageOff(pageId: string, nextBoards: Record<string, boolean>) {
    const removed = QUICK_LINK_DEFS.find((d) => d.kind === "page" && d.pageId === pageId);
    if (!removed) return;
    const currentKeys = isTest ? dQuick.keys : homeQuickLinks;
    const effective = currentKeys.length ? currentKeys : [...DEFAULT_QUICK_LINK_KEYS];
    if (!effective.includes(removed.key)) return;

    const remaining = effective.filter((k) => k !== removed.key);
    const replacement = QUICK_LINK_DEFS.find(
      (d) => d.kind === "page" && d.pageId != null && (nextBoards[d.pageId] ?? true) && !remaining.includes(d.key),
    );
    const set = new Set(replacement ? [...remaining, replacement.key] : remaining);
    const nextKeys = QUICK_LINK_DEFS.filter((d) => set.has(d.key)).map((d) => d.key);
    setQuick(nextKeys);

    const msg = replacement
      ? `‘${removed.title}’ 페이지를 꺼서 홈 바로가기에서 빼고 ‘${replacement.title}’를 추가했어요.`
      : `‘${removed.title}’ 페이지를 꺼서 홈 바로가기에서 제외했어요.`;
    setQuickLimitMsg(msg);
    window.setTimeout(() => setQuickLimitMsg(""), 3600);
  }

  // 디자인 화면에서 보여줄 값(초안이 있으면 초안, 없으면 저장된 값).
  const dBoards = boardsDraft ?? boards;
  const savedQuick: DesignPreviewSite["quick"] = { keys: homeQuickLinks, custom: homeCustomLink, youtube: youtubeUrl, instagram: instagramUrl };
  const dQuick = quickDraft ?? savedQuick;
  const dCustomActive = customActiveDraft ?? !!customPage?.isActive;
  const menuDirty = boardsDraft
    ? Object.keys({ ...boards, ...boardsDraft }).filter((k) => !!boardsDraft[k] !== !!boards[k]).length
    : 0;
  const quickDirty = quickDraft && JSON.stringify(quickDraft) !== JSON.stringify(savedQuick) ? 1 : 0;
  const customDirty = customActiveDraft !== null && customActiveDraft !== !!customPage?.isActive ? 1 : 0;
  const logoDirty = (logoPreview || null) !== savedLogo || (brandImage || null) !== savedBrandImage ? 1 : 0;

  // 빠른 이동 변경. 테스트 교회(디자인 화면 모달)는 초안에 모으고, 기존 교회는 바로 저장한다.
  function setQuick(
    nextKeys: string[],
    nextCustom: HomeCustomLink | null = dQuick.custom,
    urls: { youtube?: string | null; instagram?: string | null } = {},
  ) {
    if (!isTest) {
      void persistHomeQuickLinks(nextKeys, nextCustom, urls);
      return;
    }
    setQuickDraft({
      keys: nextKeys,
      custom: nextCustom,
      youtube: "youtube" in urls ? urls.youtube ?? null : dQuick.youtube,
      instagram: "instagram" in urls ? urls.instagram ?? null : dQuick.instagram,
    });
  }

  // 디자인 화면의 메뉴 켜기/끄기(초안). 페이지를 끄면 그 페이지를 가리키던 빠른 이동도 초안에서 정리한다.
  function toggleBoardDraft(id: string) {
    const willTurnOff = !!dBoards[id];
    const next = { ...dBoards, [id]: !dBoards[id] };
    setBoardsDraft(next);
    if (willTurnOff) syncQuickLinksAfterPageOff(id, next);
  }

  function setAboutSubDraft(key: "vision" | "history" | "staff", on: boolean) {
    setBoardsDraft({ ...dBoards, [`about-${key}`]: on });
  }

  function toggleCustomPageDraft() {
    if (!customPage) {
      openSection("custom-page");
      return;
    }
    setCustomActiveDraft(!dCustomActive);
  }

  function revertDesignExtras() {
    setLogoPreview(savedLogo);
    setLogoErr("");
    setBrandImage(savedBrandImage);
    setBrandErr("");
    setBoardsDraft(null);
    setQuickDraft(null);
    setCustomActiveDraft(null);
  }

  function toggleBoard(id: string) {
    if (id === "about" && !isTest) return;
    const willTurnOff = !!boards[id];
    setBoards((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      void persistEnabledPages(next);
      return next;
    });
    if (willTurnOff) syncQuickLinksAfterPageOff(id, { ...boards, [id]: false });
  }

  function setAboutSubSection(key: "vision" | "history" | "staff", on: boolean) {
    setBoards((prev) => {
      const next = { ...prev, [`about-${key}`]: on };
      void persistEnabledPages(next);
      return next;
    });
  }

  async function onSave(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    // 기본 정보·연락처 화면에서 필수값이 비어 있으면 저장하지 않고 토스트로 알린다.
    const target = activeSection;
    const missing: string[] = [];
    if (target === "contact") {
      if (!phone.trim()) missing.push("전화번호");
      if (!email.trim()) missing.push("이메일");
      if (!address.trim()) missing.push("주소");
    } else {
      if (!trimmedSlug) missing.push("서브도메인");
      if (!name.trim()) missing.push("교회 이름");
    }
    const invalidEmail = target === "contact" && !!email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
    if (missing.length > 0 || invalidEmail) {
      const msg = missing.length > 0 ? `필수 항목을 입력해주세요: ${missing.join(", ")}` : "이메일 형식이 올바르지 않습니다.";
      setSave("error");
      setSaveMsg(msg);
      setPublishHint(msg);
      setTimeout(() => setPublishHint(""), 3200);
      if (target !== "contact" && target !== "site") setActiveSection("site");
      return;
    }
    if (taglineOver) {
      const msg = `태그라인은 ${TAGLINE_MAX}자까지 입력할 수 있습니다. (현재 ${tagline.length}자)`;
      setSave("error");
      setSaveMsg(msg);
      setPublishHint(msg);
      setTimeout(() => setPublishHint(""), 3200);
      setActiveSection("site");
      return;
    }
    if (slugCheck === "taken") {
      setSave("error");
      setSaveMsg("이미 사용 중인 서브도메인입니다. 다른 값을 입력해주세요.");
      setActiveSection("site");
      return;
    }
    setSave("saving");
    setSaveMsg("");
    try {
      const enabledPages = Object.entries(boards)
        .filter(([, on]) => on)
        .map(([id]) => id);

      const updated = await onchurchChurch.upsertMine({
        slug,
        name,
        siteLang,
        eng: eng || null,
        tagline: taglineForSave,
        phone: phone || null,
        email: email || null,
        address: address || null,
        representative: null,
        businessNo: null,
        logoUrl: logoPreview || null,
        brandImageUrl: brandImage || null,
        youtubeUrl: youtubeUrl?.trim() || null,
        instagramUrl: instagramUrl?.trim() || null,
        liveUrl: liveUrl?.trim() || null,
        isLive,
        enabledPages,
        homeQuickLinks,
        homeCustomLink,
        homeSectionOrder,
      });
      setIsPublished(updated.isPublished);
      setChurchExistsOnServer(true);
      setSavedRequired({
        slug,
        name,
        phone: phone || "",
        email: email || "",
        address: address || "",
      });
      setSavedLogo(logoPreview || null);
      setSavedBrandImage(brandImage || null);
      setSavedTagline(tagline);
      setPreviewRev((n) => n + 1);
      setSave("saved");
      setSaveToast("변경사항이 저장되었습니다.");
      setTimeout(() => setSaveToast(""), 2500);
      setTimeout(() => setSave("idle"), 2000);
    } catch (err) {
      setSave("error");
      if (err instanceof ApiError) {
        if (err.status === 401) {
          clearTokens();
          router.push("/login");
          return;
        }
        setSaveMsg(err.message);
      } else {
        setSaveMsg("저장에 실패했습니다.");
      }
    }
  }

  function onLogout() {
    void logout({ next: "/login", peer: logoutChurchUrl(customDomain) });
  }

  // 홈페이지 버튼 클릭. 사이트 운영이 OFF면 이동을 막고 안내한다.
  // 모바일은 설정 페이지로 이동(거기서 켤 수 있음), 데스크톱은 안내만(헤더 토글이 바로 보임).
  function onClickGoHome(e: React.MouseEvent, mobile: boolean) {
    if (!isPublished) {
      e.preventDefault();
      setPublishHint(
        !allRequiredFilled
          ? "필수 단계를 모두 완료하면 사이트 운영을 켤 수 있어요."
          : mobile
            ? "사이트 운영을 켜야 홈페이지가 공개돼요. 설정에서 켜주세요."
            : "사이트 운영을 켜야 홈페이지가 공개돼요. 우측 상단 토글로 켜주세요.",
      );
      setTimeout(() => setPublishHint(""), 3200);
      if (mobile) { setActiveSection("settings"); setMobileDetail(false); }
      return;
    }
    if (slug.trim()) {
      saveSessionChurch(slug.trim());
      markHandoff(slug.trim());
    }
  }

  // 공개/비공개 토글. 처리 후 최종 공개 여부를 반환한다.
  // forceTarget 을 주면 토글이 아니라 그 상태로 맞춘다(이미 공개 중인데 첫 오픈 시각만 비어 있는 경우 재발행용).
  async function onTogglePublish(forceTarget?: boolean): Promise<boolean> {
    if (publishLoading) return isPublished;
    // 토글 버튼에서는 인자 없이, '사이트 오픈'에서는 true 로 호출한다. boolean 일 때만 강제값으로 본다.
    const target = typeof forceTarget === "boolean" ? forceTarget : !isPublished;

    if (target) {
      if (!churchExistsOnServer || !allRequiredFilled) {
        setModal("required");
        return false;
      }
      // 첫 publish 시 서버가 자동으로 7일 무료 체험을 부여하므로 클라이언트에선 차단하지 않음.
      // 체험/결제가 모두 만료된 재publish 만 차단.
      if (!subscription?.isActive && subscription?.freeTrialUntil) {
        setModal("payment");
        return false;
      }
    }

    setPublishLoading(true);
    try {
      const updated = await onchurchChurch.publish(target);
      setIsPublished(updated.church.isPublished);
      setSubscription(updated.subscription);
      return updated.church.isPublished;
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 401) {
          clearTokens();
          router.push("/login");
          return false;
        }
        if (err.code === "ONCHURCH-CHURCH-003" || err.code === "ONCHURCH-CHURCH-002") {
          setModal("required");
          return false;
        }
        if (err.code === "ONCHURCH-CHURCH-004" || err.status === 402) {
          setModal("payment");
          return false;
        }
        alert(err.message);
      } else {
        alert("사이트 운영 상태 변경에 실패했습니다.");
      }
      return false;
    } finally {
      setPublishLoading(false);
    }
  }

  const activePage = activeSection.startsWith("page:") ? activeSection.slice(5) : null;
  const activePageItem = activePage ? initial.nav.find((n) => n.id === activePage) : null;

  // 로고+교회 이름 한 장 이미지(가로형). 로고 화면과 디자인 화면의 로고 칸에 함께 쓴다.
  const brandImageBlock = (
    <div className="admin-brand-image">
      <div className="admin-brand-image-head">
        <strong>로고+교회 이름 한 장 이미지</strong>
        <small>
          올리면 홈페이지 왼쪽 위에 로고와 교회 이름 대신 이 이미지만 보입니다.
          가로형 투명 배경 PNG/SVG 권장 (예: 600×120).
        </small>
      </div>
      <div className="admin-brand-image-row">
        <div className={`admin-brand-image-preview ${brandImage ? "" : "empty"}`}>
          {brandImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={brandImage} alt={`${name || "교회"} 로고 이미지 미리보기`} />
          ) : (
            <span>없음 · 로고와 교회 이름으로 표시</span>
          )}
        </div>
        <div className="admin-brand-image-actions">
          <label className={`btn btn-secondary ${brandUploading ? "disabled" : ""}`}>
            <input type="file" accept="image/*" onChange={(e) => void onBrandFileChange(e)} disabled={brandUploading} hidden />
            <Icon.image style={{ width: 14, height: 14 }} />
            {brandUploading ? "올리는 중…" : brandImage ? "이미지 변경" : "이미지 올리기"}
          </label>
          {brandImage && !brandUploading && (
            <button type="button" className="btn btn-secondary logo-remove-btn" onClick={clearBrandImage}>
              제거
            </button>
          )}
        </div>
      </div>
      {brandErr && <p className="form-hint" style={{ margin: "8px 0 0", color: "oklch(0.55 0.18 28)" }}>{brandErr}</p>}
    </div>
  );

  // 메인 교회 폼(기본정보·연락처·로고)을 편집하는 섹션에만 개별로 넣는 저장 버튼.
  const sectionSaveBar = (
    <div className="admin-savebar">
      <div className="admin-savebar-msg">
        {save === "error" && saveMsg && <span className="phone-msg phone-msg-error">{saveMsg}</span>}
      </div>
      <div className="admin-savebar-actions">
        <button
          type="submit"
          className="btn btn-primary btn-lg"
          disabled={save === "saving" || !loaded || (!isTest && (!trimmedSlug || !name.trim())) || slugCheck === "taken" || slugCheck === "checking"}
        >
          {save === "saving" ? "저장 중..." : "변경사항 저장"}
        </button>
      </div>
    </div>
  );

  return (
    <div className={`admin-shell ${isTest && activeSection === "home-order" ? "admin-design-fit" : ""}`}>
      {/* 테스트 교회 디자인 화면은 페이지 전체가 스크롤되지 않게 화면 높이에 맞추고, 왼쪽 설정·오른쪽 미리보기가 각각 스크롤된다. */}
      {forcePwChange && <ForcePasswordChangeModal onDone={() => setForcePwChange(false)} />}
      {quickLimitMsg && (
        <div
          role="alert"
          style={{
            position: "fixed", left: "50%", bottom: 28, transform: "translateX(-50%)", zIndex: 2000,
            background: "var(--primary-deep)", color: "#fff", padding: "12px 20px", borderRadius: 999,
            fontSize: 13.5, fontWeight: 600, boxShadow: "0 8px 24px oklch(0 0 0 / 0.25)",
          }}
        >
          {quickLimitMsg}
        </div>
      )}
      {saveToast && (
        <div
          role="status"
          style={{
            position: "fixed", left: "50%", bottom: 28, transform: "translateX(-50%)", zIndex: 2000,
            background: "oklch(0.52 0.13 145)", color: "#fff", padding: "12px 20px", borderRadius: 999,
            fontSize: 13.5, fontWeight: 600, boxShadow: "0 8px 24px oklch(0 0 0 / 0.25)",
            display: "inline-flex", alignItems: "center", gap: 8, whiteSpace: "nowrap",
          }}
        >
          <span aria-hidden="true">✓</span>
          {saveToast}
        </div>
      )}
      {publishHint && (
        <div
          role="status"
          style={{
            position: "fixed", left: "50%", bottom: 88, transform: "translateX(-50%)", zIndex: 2000,
            background: "oklch(0.6 0.16 50)", color: "#fff", padding: "12px 18px", borderRadius: 16,
            fontSize: 13.5, fontWeight: 600, boxShadow: "0 8px 24px oklch(0 0 0 / 0.25)",
            display: "inline-flex", alignItems: "center", gap: 8, maxWidth: "calc(100vw - 32px)",
          }}
        >
          <span aria-hidden="true">⚠️</span>
          {publishHint}
        </div>
      )}
      {/* 테스트 교회는 상단바 없이 로고·사이트 운영·홈페이지 바로가기·로그아웃을 왼쪽 사이드바에 둔다. */}
      {!isTest && (
      <header className="admin-topbar onboarded">
        <div className="admin-topbar-inner">
          <Link
            href="/admin"
            className="brand"
            onClick={(e) => {
              // 새로고침 없이 첫 화면으로 리셋: 홈 그룹 + 모바일은 메뉴 목록(상세에 있더라도 빠져나온다).
              e.preventDefault();
              setNavGroup("home");
              setMobileDetail(false);
              setActiveSection(isTest ? "home-order" : "site");
              if (isTest) setAreaV2("design");
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/everychurch-logo.jpeg" alt="온교회" className="brand-logo" />
            <div className="brand-text">
              <div className="brand-name">관리자 콘솔</div>
              <div className="brand-eng">ONCHURCH ADMIN</div>
            </div>
          </Link>
          <div className="admin-topbar-actions">
            <SubscriptionBadge subscription={subscription} />
              <div className="admin-publish-toggle" aria-live="polite">
                <span className="admin-publish-toggle-label">
                  <span className="admin-action-label">사이트 운영</span>
                  <span className={`admin-publish-state ${isPublished ? "on" : "off"}`}>
                    {isPublished ? "ON" : !allRequiredFilled ? "🔒 OFF" : "OFF"}
                  </span>
                </span>
                <button
                  type="button"
                  className={`toggle ${isPublished ? "on" : ""}`}
                  onClick={() => void onTogglePublish()}
                  disabled={!loaded || publishLoading}
                  aria-label="사이트 운영 토글"
                  aria-pressed={isPublished}
                  title={
                    isPublished
                      ? "클릭하면 사이트를 비공개로 전환합니다"
                      : allRequiredFilled
                        ? "클릭하면 사이트를 공개합니다"
                        : `필수 ${requiredTotal - requiredDoneCount}단계를 완료하면 공개할 수 있어요`
                  }
                />
              </div>
              <Link
                href={previewHref}
                className="btn btn-secondary"
                target="_blank"
                onClick={(e) => onClickGoHome(e, false)}
              >
                <Icon.arrow style={{ width: 14, height: 14 }} />
                <span className="admin-action-label">홈페이지 바로가기</span>
                <span className="admin-action-label-mobile">홈페이지</span>
              </Link>
          </div>
          {/* 모바일: 로그아웃 자리에 홈페이지 이동 버튼. 로그아웃은 바텀 '설정' 탭으로 이동. */}
          <Link
            href={previewHref}
            className="btn btn-secondary admin-topbar-home-mobile"
            target="_blank"
            onClick={(e) => onClickGoHome(e, true)}
          >
            <Icon.arrow style={{ width: 14, height: 14 }} />
            홈페이지
          </Link>
          <button type="button" className="btn btn-ghost admin-logout" onClick={onLogout}>
            로그아웃
          </button>
        </div>
      </header>
      )}

      {/* 테스트 교회 모바일(768px 이하): 사이드바 대신 상단바(교회·운영 토글·더보기) + 하단 탭. 데스크톱에서는 CSS로 숨김. */}
      {isTest && (
        <header className="admin-m-bar">
          <div className="admin-m-church">
            {logoPreview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img className="admin-v2-church-mark admin-v2-church-logo" src={logoPreview} alt="" />
            ) : (
              <div className="admin-v2-church-mark" aria-hidden="true">{(name || "교").slice(0, 1)}</div>
            )}
            <div className="admin-m-church-text">
              <div className="admin-m-church-name">{name || "교회 이름"}</div>
              <div className={`admin-m-church-status ${isPublished ? "on" : ""} ${subscription && !subscription.isActive ? "expired" : ""}`}>
                <span className="admin-v2-status-dot" aria-hidden="true" />
                {isPublished ? "운영 중" : "비공개"}
                {subscription && (() => {
                  const until = subscription.isActive ? (subscription.isFreeTrial ? subscription.freeTrialUntil : subscription.paidUntil) : null;
                  return <span className="admin-m-church-period">{until ? `${formatYMD(until)}까지` : "기간 만료"}</span>;
                })()}
              </div>
            </div>
          </div>
          <button
            type="button"
            className={`toggle ${isPublished ? "on" : ""}`}
            onClick={() => void onTogglePublish()}
            disabled={!loaded || publishLoading}
            aria-label="사이트 운영"
            aria-pressed={isPublished}
          />
          <div className="admin-m-more">
            <button
              type="button"
              className="admin-m-more-btn"
              aria-label="더보기"
              aria-expanded={mobileMenu}
              onClick={() => setMobileMenu((v) => !v)}
            >
              <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">
                <circle cx="12" cy="5" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="12" cy="19" r="1.8" />
              </svg>
            </button>
            {mobileMenu && (
              <>
                <button type="button" className="admin-m-menu-scrim" aria-label="메뉴 닫기" onClick={() => setMobileMenu(false)} />
                <div className="admin-m-menu" role="menu">
                  {slug && (
                    <Link href={previewHref} target="_blank" role="menuitem" className="admin-m-menu-item" onClick={(e) => { setMobileMenu(false); onClickGoHome(e, false); }}>
                      <Icon.globe style={{ width: 18, height: 18 }} />
                      <span>
                        홈페이지 보기
                        <small>{slug}.everychurch.co.kr</small>
                      </span>
                    </Link>
                  )}
                  <a href="http://pf.kakao.com/_slJXX/chat" target="_blank" rel="noopener noreferrer" role="menuitem" className="admin-m-menu-item" onClick={() => setMobileMenu(false)}>
                    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" />
                    </svg>
                    <span>카카오톡 문의</span>
                  </a>
                  <button type="button" role="menuitem" className="admin-m-menu-item" onClick={onLogout}>
                    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l5-5-5-5M15 12H4" />
                    </svg>
                    <span>로그아웃</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </header>
      )}

      <main className="admin-main">
        <form onSubmit={onSave} noValidate={isTest} className={`admin-layout ${isTest ? "admin-v2" : ""} ${isTest && sideCollapsed ? "side-collapsed" : ""} ${activeSection === "settings" ? "settings-active" : ""} ${mobileDetail ? "mobile-detail" : ""}`}>
          {isTest && (
          <aside className={`admin-sidebar admin-sidebar-v2 ${sideCollapsed ? "collapsed" : ""}`}>
            {/* 교회: 이름과 홈페이지 주소. 주소를 누르면 홈페이지가 새 탭으로 열린다(운영 OFF면 안내). */}
            <div className="admin-v2-church">
              {logoPreview ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img className="admin-v2-church-mark admin-v2-church-logo" src={logoPreview} alt="" />
              ) : (
                <div className="admin-v2-church-mark" aria-hidden="true">{(name || "교").slice(0, 1)}</div>
              )}
              <div className="admin-v2-church-text">
                <div className="admin-v2-church-name">{name || "교회 이름"}</div>
                {slug ? (
                  <Link href={previewHref} target="_blank" className="admin-v2-church-link" title="홈페이지 바로가기" onClick={(e) => onClickGoHome(e, false)}>
                    <span>{slug}.everychurch.co.kr</span>
                    <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M7 17 17 7M9 7h8v8" />
                    </svg>
                  </Link>
                ) : (
                  <div className="admin-v2-church-slug">서브도메인 미설정</div>
                )}
              </div>
            </div>

            {/* 사이트 운영 상태와 이용 기간 */}
            <div className={`admin-v2-status ${isPublished ? "on" : "off"}`}>
              <div className="admin-v2-status-row">
                <span className="admin-v2-status-label">
                  <span className="admin-v2-status-dot" aria-hidden="true" />
                  {isPublished ? "운영 중" : !allRequiredFilled ? "비공개 · 필수 입력 필요" : "비공개"}
                </span>
                <button
                  type="button"
                  className={`toggle ${isPublished ? "on" : ""}`}
                  onClick={() => void onTogglePublish()}
                  disabled={!loaded || publishLoading}
                  aria-label="사이트 운영"
                  aria-pressed={isPublished}
                  title={
                    isPublished
                      ? "클릭하면 사이트를 비공개로 전환합니다"
                      : allRequiredFilled
                        ? "클릭하면 사이트를 공개합니다"
                        : `필수 ${requiredTotal - requiredDoneCount}단계를 완료하면 공개할 수 있어요`
                  }
                />
              </div>
              {subscription && (() => {
                const until = subscription.isActive ? (subscription.isFreeTrial ? subscription.freeTrialUntil : subscription.paidUntil) : null;
                return (
                  <div className={`admin-v2-status-period ${subscription.isActive ? "" : "expired"}`}>
                    {until
                      ? `${formatYMD(until)}까지 ${subscription.isFreeTrial ? "무료 체험" : "이용 가능"}`
                      : "이용 기간 만료 · 결제가 필요해요"}
                  </div>
                );
              })()}
            </div>

            {/* 내 홈페이지를 새 탭으로 연다(운영 OFF면 안내만). 접힌 사이드바에서는 아이콘만 보인다. */}
            {slug && (
              <Link href={previewHref} target="_blank" className="admin-sidebar-item admin-v2-gohome" title="홈페이지 보기" onClick={(e) => onClickGoHome(e, false)}>
                <Icon.globe style={{ width: 18, height: 18 }} />
                <span className="admin-sidebar-item-label">홈페이지 보기</span>
                <svg className="admin-v2-gohome-arrow" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M7 17 17 7M9 7h8v8" />
                </svg>
              </Link>
            )}

            <div className="admin-sidebar-group admin-sidebar-areas">
              {areaMeta.map((a) => {
                const AreaIcon = Icon[a.icon];
                return (
                  <button
                    key={a.key}
                    type="button"
                    className={`admin-sidebar-item admin-sidebar-area ${areaV2 === a.key ? "active" : ""}`}
                    aria-current={areaV2 === a.key ? "page" : undefined}
                    onClick={() => selectArea(a.key)}
                  >
                    <AreaIcon style={{ width: 18, height: 18 }} />
                    <span className="admin-sidebar-item-label">{a.label}</span>
                    {a.key === "design" && !allRequiredFilled && <span className="admin-sidebar-pill incomplete" title="필수 설정 미완료">{requiredTotal - requiredDoneCount}</span>}
                    {(a.key === "saints" || a.key === "finance") && saintsLocked && <span className="admin-sidebar-pill optional">결제</span>}
                    {a.key === "ppt" && showPptNew && <span className="admin-sidebar-pill new">NEW</span>}
                  </button>
                );
              })}
            </div>

            <div className="admin-v2-side-foot">
              <a href="http://pf.kakao.com/_slJXX/chat" target="_blank" rel="noopener noreferrer" className="admin-v2-foot-item">
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" />
                </svg>
                <span className="admin-sidebar-item-label">카카오톡 문의</span>
              </a>
              <button type="button" className="admin-v2-foot-item" onClick={onLogout}>
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l5-5-5-5M15 12H4" />
                </svg>
                <span className="admin-sidebar-item-label">로그아웃</span>
              </button>
              <button
                type="button"
                className="admin-v2-foot-item admin-v2-collapse"
                onClick={toggleSideCollapsed}
                aria-pressed={sideCollapsed}
                title={sideCollapsed ? "사이드바 고정 펼치기" : "사이드바 접기"}
              >
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <rect x="3" y="4" width="18" height="16" rx="2" />
                  <path d="M9 4v16" />
                  <path d={sideCollapsed ? "M14 10l2 2-2 2" : "M17 10l-2 2 2 2"} />
                </svg>
                <span className="admin-sidebar-item-label">{sideCollapsed ? "사이드바 펼치기" : "사이드바 접기"}</span>
              </button>
            </div>
          </aside>
          )}

          {!isTest && (
          <aside className="admin-sidebar">
            <div className="admin-sidebar-switch">
              <button
                type="button"
                className={`btn ${navGroup === "home" ? "btn-primary" : "btn-secondary"}`}
                style={{ flex: 1, justifyContent: "center" }}
                onClick={() => selectNavGroup("home")}
              >
                홈페이지
              </button>
              <button
                type="button"
                className={`btn ${navGroup === "saints" ? "btn-primary" : "btn-secondary"}`}
                style={{ flex: 1, justifyContent: "center" }}
                onClick={() => selectNavGroup("saints")}
              >
                성도관리
              </button>
            </div>

            {navGroup === "home" && (
            <>
            <div className="admin-sidebar-group">
              <div className="admin-sidebar-eyebrow">필수 설정</div>
              <button
                type="button"
                className={`admin-sidebar-item ${activeSection === "site" ? "active" : ""} ${siteRequiredFilled ? "is-complete" : "is-incomplete"}`}
                onClick={() => openSection("site")}
              >
                <span className="admin-sidebar-item-label">기본 정보</span>
                <span
                  className={`admin-sidebar-pill ${siteRequiredFilled ? "complete" : "incomplete"}`}
                  aria-label={siteRequiredFilled ? "필수 항목 입력 완료" : "필수 항목 미입력"}
                >
                  {siteRequiredFilled ? "필수 ✓" : "필수 미입력"}
                </span>
              </button>
              <button
                type="button"
                className={`admin-sidebar-item ${activeSection === "contact" ? "active" : ""} ${contactRequiredFilled ? "is-complete" : "is-incomplete"}`}
                onClick={() => openSection("contact")}
              >
                <span className="admin-sidebar-item-label">연락처</span>
                <span
                  className={`admin-sidebar-pill ${contactRequiredFilled ? "complete" : "incomplete"}`}
                  aria-label={contactRequiredFilled ? "필수 항목 입력 완료" : "필수 항목 미입력"}
                >
                  {contactRequiredFilled ? "필수 ✓" : "필수 미입력"}
                </span>
              </button>
            </div>

            <div className="admin-sidebar-group">
              <div className="admin-sidebar-eyebrow">홈 꾸미기</div>
              <button
                type="button"
                className={`admin-sidebar-item ${activeSection === "logo" ? "active" : ""}`}
                onClick={() => openSection("logo")}
              >
                <span className="admin-sidebar-item-label">로고</span>
                <span className="admin-sidebar-pill optional">선택</span>
              </button>
              <button
                type="button"
                className={`admin-sidebar-item ${activeSection === "banners" ? "active" : ""}`}
                onClick={() => openSection("banners")}
              >
                <span className="admin-sidebar-item-label">홈 배너</span>
                <span className="admin-sidebar-pill optional">선택</span>
              </button>
              <button
                type="button"
                className={`admin-sidebar-item ${activeSection === "home-order" ? "active" : ""}`}
                onClick={() => openSection("home-order")}
              >
                <span className="admin-sidebar-item-label">{isTest ? "디자인" : "홈화면 구성"}</span>
                <span className="admin-sidebar-pill optional">선택</span>
              </button>
            </div>

            <div className="admin-sidebar-group">
              <div className="admin-sidebar-eyebrow">결제 · 자료</div>
              <button
                type="button"
                className={`admin-sidebar-item admin-sidebar-item-billing ${activeSection === "billing" ? "active" : ""}`}
                onClick={() => openSection("billing")}
              >
                <span className="admin-sidebar-item-label">결제 · 입금 계좌</span>
                <span className="admin-sidebar-pill billing">계좌</span>
              </button>
              <button
                type="button"
                className={`admin-sidebar-item ${activeSection === "export" ? "active" : ""}`}
                onClick={() => openSection("export")}
              >
                <span className="admin-sidebar-item-label">자료 내려받기</span>
              </button>
            </div>

            {/* 주보 만들기 - 임시 숨김
            <div className="admin-sidebar-group">
              <div className="admin-sidebar-eyebrow">도구</div>
              <button
                type="button"
                className={`admin-sidebar-item ${activeSection === "bulletin" ? "active" : ""}`}
                onClick={() => setActiveSection("bulletin")}
              >
                <span className="admin-sidebar-item-label">주보 만들기</span>
                <span className="admin-sidebar-pill optional">PDF</span>
              </button>
            </div>
            */}

            <div className="admin-sidebar-group">
              <div className="admin-sidebar-eyebrow">도움말</div>
              <a
                href="http://pf.kakao.com/_slJXX/chat"
                target="_blank"
                rel="noopener noreferrer"
                className="admin-sidebar-item"
              >
                <span className="admin-sidebar-item-label">문의</span>
                <span className="admin-sidebar-pill optional">카카오톡</span>
              </a>
            </div>

            <div className="admin-sidebar-group">
              <div className="admin-sidebar-eyebrow">페이지</div>
              {initial.nav.filter((n) => n.id !== "directions").map((n) => {
                const on = boards[n.id] ?? true;
                const isActive = activeSection === `page:${n.id}`;
                const isRequired = n.id === "about" || n.id === "worship";
                const requiredFilled =
                  n.id === "about" ? aboutFilled : n.id === "worship" ? worshipFilled : false;
                const completionClass = isRequired
                  ? requiredFilled
                    ? "is-complete"
                    : "is-incomplete"
                  : "";
                return (
                  <div
                    key={n.id}
                    className={`admin-sidebar-page ${isActive ? "active" : ""} ${completionClass}`}
                  >
                    <button
                      type="button"
                      className="admin-sidebar-page-label"
                      onClick={() => openSection(`page:${n.id}` as SectionKey)}
                    >
                      <span>{n.label}</span>
                    </button>
                    {isRequired ? (
                      <span
                        className={`admin-sidebar-pill ${requiredFilled ? "complete" : "incomplete"}`}
                        aria-label={requiredFilled ? "필수 항목 입력 완료" : "필수 항목 미입력"}
                        style={{ fontSize: 10 }}
                      >
                        {requiredFilled ? "필수 ✓" : "필수 미입력"}
                      </span>
                    ) : (
                      <button
                        type="button"
                        className={`toggle ${on ? "on" : ""}`}
                        onClick={() => toggleBoard(n.id)}
                        aria-label={`${n.label} 활성화`}
                        aria-pressed={on}
                      />
                    )}
                  </div>
                );
              })}

              <div className={`admin-sidebar-page ${activeSection === "custom-page" ? "active" : ""}`}>
                <button
                  type="button"
                  className="admin-sidebar-page-label"
                  onClick={() => openSection("custom-page")}
                >
                  <span>{customPage?.title?.trim() || "새 페이지"}</span>
                  {customPage?.visibility === "member" && (
                    <span className="admin-sidebar-pill billing" style={{ fontSize: 10 }}>회원공개</span>
                  )}
                </button>
                <button
                  type="button"
                  className={`toggle ${customPage?.isActive ? "on" : ""}`}
                  onClick={() => void toggleCustomPage()}
                  aria-label="새 페이지 활성화"
                  aria-pressed={!!customPage?.isActive}
                />
              </div>
            </div>
            </>
            )}

            {navGroup === "saints" && (
            <div className="admin-sidebar-group">
              <div className="admin-sidebar-eyebrow">성도관리</div>
              <button
                type="button"
                className={`admin-sidebar-item ${activeSection === "saints-roster" ? "active" : ""}`}
                onClick={() => openSection("saints-roster")}
              >
                <span className="admin-sidebar-item-label">성도 명부</span>
                <span className="admin-sidebar-pill optional">명부</span>
              </button>
              <button
                type="button"
                className={`admin-sidebar-item ${activeSection === "visitations" ? "active" : ""}`}
                onClick={() => openSection("visitations")}
              >
                <span className="admin-sidebar-item-label">심방 관리</span>
                <span className="admin-sidebar-pill optional">심방</span>
              </button>
              <button
                type="button"
                className={`admin-sidebar-item ${activeSection === "attendance" ? "active" : ""}`}
                onClick={() => openSection("attendance")}
              >
                <span className="admin-sidebar-item-label">출석체크</span>
                <span className="admin-sidebar-pill optional">출석</span>
              </button>
              {canArea("finance") && (
                <button
                  type="button"
                  className={`admin-sidebar-item ${activeSection === "finance" ? "active" : ""}`}
                  onClick={() => openSection("finance")}
                >
                  <span className="admin-sidebar-item-label">재정 관리</span>
                  <span className="admin-sidebar-pill optional">재정</span>
                </button>
              )}
              <button
                type="button"
                className={`admin-sidebar-item ${activeSection === "members" ? "active" : ""}`}
                onClick={() => openSection("members")}
              >
                <span className="admin-sidebar-item-label">홈페이지 회원</span>
                <span className="admin-sidebar-pill optional">계정</span>
              </button>
            </div>
            )}
          </aside>
          )}

          <div className="admin-content">
            {/* 테스트 교회(5개 영역 개편)는 본문을 넓게 써서 미리보기·표가 더 크게 보이게 한다. */}
            <div className={`admin-container ${isTest ? "admin-container-wide" : ""}`}>
              {/* 모바일 상세 화면 상단 뒤로가기 — 메뉴 목록으로 복귀. 데스크톱에서는 CSS로 숨김. */}
              <button type="button" className="admin-mobile-back" onClick={() => setMobileDetail(false)}>
                <Icon.chevL style={{ width: 18, height: 18 }} />
                뒤로
              </button>
              {/* 모바일 바텀 '설정' 탭 화면: 구독(디데이) · 사이트 운영 · 로그아웃 */}
              {/* 5개 영역 개편: 현재 영역의 하위 항목을 본문 상단 탭 바로 보여준다. 콘텐츠 영역은 페이지 목록 + 공개 토글. */}
              {/* 필수 설정이 덜 끝났으면 어느 화면에서든 한 줄로 알려준다. */}
              {isTest && !allRequiredFilled && (
                <div className="admin-v2-required" role="status">
                  <span>사이트 공개에 필요한 필수 설정 <strong>{requiredTotal - requiredDoneCount}</strong>개가 남았습니다.</span>
                  <span className="admin-v2-required-links">
                    {requiredSteps.filter((st) => !st.done).map((st) => (
                      <button key={st.target} type="button" onClick={() => openSection(st.target)}>{st.label}</button>
                    ))}
                  </span>
                </div>
              )}
              {/* 재정 관리는 하위 항목이 하나라 화면 제목·탭(장부·연간 보고·헌금자별)만 둔다. */}
              {isTest && areaV2 !== "design" && areaV2 !== "finance" && (
                <div className={`admin-v2-bar ${(AREA_ITEMS[areaV2] ?? []).length <= 1 ? "single" : ""}`}>
                  <div className="admin-v2-bar-title">{AREA_META.find((a) => a.key === areaV2)?.label}</div>
                  <div className="admin-v2-tabs" role="tablist">
                    {(AREA_ITEMS[areaV2] ?? []).map((it) => (
                      <div key={it.key} className={`admin-v2-tab ${activeSection === it.key ? "active" : ""}`}>
                        <button type="button" role="tab" aria-selected={activeSection === it.key} onClick={() => openSection(it.key)}>
                          {it.label}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {/* 디자인 화면의 줄·교회 정보 카드에서 들어온 내용 관리 화면 — 위에 '디자인으로' 돌아가는 줄을 둔다. */}
              {isTest && areaV2 === "design" && activeSection !== "home-order" && activeSection !== "home" && (
                <div className="admin-v2-back">
                  <button type="button" className="admin-v2-back-btn" onClick={() => openSection("home-order")}>
                    <Icon.chevL style={{ width: 16, height: 16 }} />
                    홈페이지
                  </button>
                  <span className="admin-v2-back-title">
                    {activeSection === "site"
                      ? "기본 정보"
                      : activeSection === "contact"
                        ? "연락처"
                        : activeSection === "directions"
                          ? initial.nav.find((n) => n.id === "directions")?.label ?? "찾아오시는 길"
                        : activeSection === "banners"
                          ? "홈 배너"
                          : activeSection === "logo"
                            ? "로고"
                            : activeSection === "custom-page"
                              ? customPage?.title?.trim() || "새 페이지"
                              : activeSection === "bulletin"
                                ? "주보"
                                : activePageItem?.label ?? ""}
                  </span>
                </div>
              )}


              {activeSection === "settings" && (
                <section className={`admin-section ${isTest ? "admin-v2-mobile-only" : ""}`}>
                  <div className="admin-section-head">
                    <div className="admin-section-eyebrow">SETTINGS</div>
                    <h2>설정</h2>
                    <p>구독 상태 확인, 사이트 공개 전환, 로그아웃을 할 수 있어요.</p>
                  </div>
                  <div className="admin-section-body" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                    <div className="admin-settings-row">
                      <div className="admin-settings-row-label">
                        <strong>구독 상태</strong>
                        <span>남은 기간과 결제 상태입니다.</span>
                      </div>
                      <SubscriptionBadge subscription={subscription} />
                    </div>
                    <div className="admin-settings-row">
                      <div className="admin-settings-row-label">
                        <strong>사이트 운영</strong>
                        <span>{isPublished ? "방문자에게 공개 중입니다." : "현재 비공개 상태입니다."}</span>
                      </div>
                      <div className="admin-publish-toggle" aria-live="polite">
                        <span className={`admin-publish-state ${isPublished ? "on" : "off"}`}>
                          {isPublished ? "ON" : !allRequiredFilled ? "🔒 OFF" : "OFF"}
                        </span>
                        <button
                          type="button"
                          className={`toggle ${isPublished ? "on" : ""}`}
                          onClick={() => void onTogglePublish()}
                          disabled={!loaded || publishLoading}
                          aria-label="사이트 운영 토글"
                          aria-pressed={isPublished}
                        />
                      </div>
                    </div>
                    <button type="button" className="btn btn-secondary admin-settings-logout" onClick={onLogout}>
                      로그아웃
                    </button>
                  </div>
                </section>
              )}

              {activeSection === "site" && (
                <section className="admin-section">
                  <div className="admin-section-head">
                    <div className="admin-section-eyebrow">SITE</div>
                    <h2>사이트 기본 정보</h2>
                    <p>방문자에게 노출되는 교회의 식별 정보입니다.</p>
                  </div>
                  {!siteRequiredFilled && (
                    <div className="admin-section-banner incomplete">
                      <span className="admin-section-banner-icon">!</span>
                      <span>
                        필수 항목 미입력 — <strong>서브도메인</strong>, <strong>교회 이름(한글)</strong>을 입력해주세요.
                      </span>
                    </div>
                  )}
                  <div className="admin-section-body">
                    <div className="form-row full">
                      <label htmlFor="ad-slug">
                        서브도메인 <span className="required-mark" aria-hidden="true">*</span>
                        {slugLocked && (
                          <a
                            className="slug-locked-badge"
                            href="http://pf.kakao.com/_slJXX/chat"
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <span aria-hidden="true">🔒</span> 발급 완료 · 변경 시 문의 주세요
                          </a>
                        )}
                      </label>
                      <div className={`slug-input${slugLocked ? " slug-input-locked" : ""}`}>
                        <span className="slug-prefix">https://</span>
                        <input
                          id="ad-slug"
                          type="text"
                          value={slug}
                          onChange={(e) => {
                            if (slugLocked) return;
                            setSlug(e.target.value.replace(/[^a-z0-9-]/g, "").slice(0, 30));
                          }}
                          required
                          readOnly={slugLocked}
                          aria-readonly={slugLocked}
                        />
                        <span className="slug-suffix">.everychurch.co.kr</span>
                      </div>
                      {slugLocked ? (
                        <span className="form-hint">
                          서브도메인은 최초 1회만 발급되며 변경할 수 없습니다. 변경이 필요하면 왼쪽 메뉴의 ‘카카오톡 문의’를 이용해 주세요.
                        </span>
                      ) : (
                        <>
                          <span className="form-hint">영문 소문자, 숫자, 하이픈만 사용 가능 · 한 번 발급되면 변경할 수 없습니다.</span>
                          {trimmedSlug && (
                            <span
                              className={`form-hint slug-check slug-check-${slugCheck}`}
                              aria-live="polite"
                              style={{ marginTop: 2 }}
                            >
                              {slugCheck === "checking" && "확인 중..."}
                              {slugCheck === "available" && "✓ 사용 가능한 서브도메인입니다."}
                              {slugCheck === "taken" && "✕ 이미 사용 중인 서브도메인입니다."}
                            </span>
                          )}
                        </>
                      )}
                    </div>

                    <div className="form-grid">
                      <div className="form-row">
                        <label htmlFor="ad-name">
                          교회 이름 (한글) <span className="required-mark" aria-hidden="true">*</span>
                        </label>
                        <input id="ad-name" type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="온교회" required />
                      </div>
                      <div className="form-row">
                        <label htmlFor="ad-eng">영문명</label>
                        <input id="ad-eng" type="text" value={eng} onChange={(e) => setEng(e.target.value)} placeholder="SUNGDONG CHURCH" />
                      </div>
                      <div className="form-row full">
                        <label htmlFor="ad-tagline">태그라인</label>
                        <input
                          id="ad-tagline"
                          type="text"
                          value={tagline}
                          onChange={(e) => setTagline(e.target.value)}
                          placeholder="은혜와 진리가 흐르는 공동체"
                          aria-invalid={taglineOver}
                          aria-describedby="ad-tagline-count"
                          style={taglineOver ? { borderColor: "oklch(0.6 0.2 25)", boxShadow: "0 0 0 3px oklch(0.6 0.2 25 / 0.15)" } : undefined}
                        />
                        <span id="ad-tagline-count" className="form-hint" aria-live="polite" style={{ marginTop: 4, display: "flex", justifyContent: "space-between", gap: 8, color: taglineOver ? "oklch(0.55 0.18 28)" : undefined }}>
                          <span>{taglineOver ? `${TAGLINE_MAX}자를 넘으면 저장되지 않습니다. ${tagline.length - TAGLINE_MAX}자를 줄여주세요.` : ""}</span>
                          <span style={{ fontWeight: taglineOver ? 600 : undefined }}>{tagline.length}/{TAGLINE_MAX}자</span>
                        </span>
                      </div>
                      <div className="form-row full">
                        <label>홈페이지 언어</label>
                        <div style={{ display: "inline-flex", gap: 6, background: "var(--bg-tinted)", padding: 4, borderRadius: 10, border: "1px solid var(--line)", width: "max-content" }}>
                          {([["ko", "한국어"], ["en", "English"]] as const).map(([v, lbl]) => (
                            <button
                              key={v}
                              type="button"
                              onClick={() => setSiteLang(v)}
                              style={{
                                padding: "8px 18px", borderRadius: 7, border: 0, cursor: "pointer",
                                fontSize: 14, fontWeight: 600, fontFamily: "inherit",
                                background: siteLang === v ? "var(--primary)" : "transparent",
                                color: siteLang === v ? "#fff" : "var(--ink-2)",
                              }}
                            >
                              {lbl}
                            </button>
                          ))}
                        </div>
                        <span className="form-hint" style={{ marginTop: 6 }}>
                          영어를 선택하면 공개 홈페이지의 메뉴·버튼 등 고정 문구가 영어로 표시됩니다. 교회가 직접 입력한 글 내용(설교 제목·공지·소개 등)은 입력한 언어 그대로 노출됩니다.
                        </span>
                      </div>
                    </div>
                    {sectionSaveBar}
                    <QrCodesBlock slug={savedRequired.slug} customDomain={customDomain} />
                  </div>
                </section>
              )}

              {activeSection === "logo" && (
                <section className="admin-section">
                  <div className="admin-section-head">
                    <div className="admin-section-eyebrow">LOGO</div>
                    <h2>로고 이미지</h2>
                    <p>네비게이션과 풋터에 표시됩니다. 정사각형 PNG/SVG 권장 (256×256 이상). 로고와 교회 이름이 한 장에 담긴 이미지가 있다면 아래에 따로 올릴 수 있습니다.</p>
                  </div>
                  <div className="admin-section-body">
                    <div className="logo-row">
                      <div className="logo-preview">
                        {logoPreview ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={logoPreview} alt="logo preview" />
                        ) : (
                          <div className="logo-placeholder">
                            <Icon.image width={28} height={28} />
                            <span>로고 미리보기</span>
                          </div>
                        )}
                      </div>
                      <div className="logo-actions">
                        <input
                          ref={fileRef}
                          type="file"
                          accept="image/*"
                          onChange={onFileChange}
                          style={{ display: "none" }}
                        />
                        <button type="button" className="btn btn-primary" onClick={onPickFile} disabled={logoUploading}>
                          <Icon.image style={{ width: 14, height: 14 }} />
                          {logoUploading ? "업로드 중..." : logoPreview ? "이미지 변경" : "이미지 업로드"}
                        </button>
                        {logoPreview && !logoUploading && (
                          <button type="button" className="btn btn-secondary logo-remove-btn" onClick={clearLogo}>
                            제거
                          </button>
                        )}
                        {logoErr && <p className="form-hint" style={{ marginTop: 4, color: "oklch(0.55 0.18 28)" }}>{logoErr}</p>}
                        <p className="form-hint" style={{ marginTop: 4 }}>JPG/PNG/SVG. 정사각형 권장 (256×256 이상).</p>
                      </div>
                    </div>
                    <div className="logo-presets">
                      <div className="logo-presets-label">또는 교단 로고에서 선택</div>
                      <div className="logo-presets-grid">
                        {DENOMINATION_LOGOS.map((p) => {
                          const selected = logoPreview === p.url;
                          return (
                            <button
                              type="button"
                              key={p.url}
                              className={`logo-preset ${selected ? "selected" : ""}`}
                              onClick={() => { setLogoPreview(p.url); setLogoErr(""); }}
                              aria-pressed={selected}
                              aria-label={p.label}
                            >
                              <div className="logo-preset-img">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={p.url} alt="" />
                              </div>
                              <span className="logo-preset-name">{p.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    {brandImageBlock}
                    {sectionSaveBar}
                  </div>
                </section>
              )}

              {activeSection === "contact" && (
                <section className="admin-section">
                  <div className="admin-section-head">
                    <div className="admin-section-eyebrow">CONTACT</div>
                    <h2>교회 연락처</h2>
                    <p>풋터와 &quot;찾아오시는 길&quot; 페이지에 사용됩니다.</p>
                  </div>
                  {!contactRequiredFilled && (
                    <div className="admin-section-banner incomplete">
                      <span className="admin-section-banner-icon">!</span>
                      <span>
                        필수 항목 미입력 —
                        {!phone.trim() && " 전화번호"}
                        {!email.trim() && " 이메일"}
                        {!address.trim() && " 주소"}
                        {" "}을 입력해주세요.
                      </span>
                    </div>
                  )}
                  <div className="admin-section-body">
                    <div className="form-grid">
                      <div className="form-row">
                        <label htmlFor="ad-phone">
                          전화번호 <span className="required-mark" aria-hidden="true">*</span>
                        </label>
                        <input id="ad-phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="02-1234-5678" required />
                      </div>
                      <div className="form-row">
                        <label htmlFor="ad-email">
                          이메일 <span className="required-mark" aria-hidden="true">*</span>
                        </label>
                        <input id="ad-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="hello@onchurch.kr" required />
                      </div>
                      <div className="form-row full">
                        <label htmlFor="ad-address">
                          주소 <span className="required-mark" aria-hidden="true">*</span>
                        </label>
                        <AddressPicker
                          id="ad-address"
                          value={address}
                          onChange={setAddress}
                          placeholder="서울특별시 강남구 테헤란로 ..."
                          required
                          churchName={name}
                        />
                      </div>
                      {!isTest && (
                      <>
                      <div className="form-row full">
                        <label htmlFor="ad-youtube-channel">유튜브 채널 주소</label>
                        <input
                          id="ad-youtube-channel"
                          type="url"
                          value={youtubeUrl ?? ""}
                          onChange={(e) => setYoutubeUrl(e.target.value)}
                          placeholder="https://www.youtube.com/@yourchurch"
                        />
                        <p className="form-hint">입력하면 홈 메인 빠른 이동에 &lsquo;유튜브&rsquo; 바로가기가 노출됩니다. 비워두면 숨겨집니다. (실시간 방송은 말씀 메뉴에서 설정)</p>
                      </div>
                      <div className="form-row full">
                        <label htmlFor="ad-instagram">인스타그램 주소</label>
                        <input
                          id="ad-instagram"
                          type="url"
                          value={instagramUrl ?? ""}
                          onChange={(e) => setInstagramUrl(e.target.value)}
                          placeholder="https://www.instagram.com/yourchurch"
                        />
                        <p className="form-hint">입력하면 홈 바로가기에 &lsquo;인스타그램&rsquo;을 추가할 수 있습니다. (홈 구성 메뉴에서 노출 항목 선택)</p>
                      </div>
                      </>
                      )}
                    </div>
                    {sectionSaveBar}
                    {/* 테스트 교회는 오시는 길 안내를 '찾아오시는 길' 내용 관리(directions)에서 따로 편집한다. */}
                    {!isTest && <DirectionsEditor />}
                  </div>
                </section>
              )}

              {activeSection === "directions" && (
                <section className="admin-section">
                  <div className="admin-section-head">
                    <div className="admin-section-eyebrow">DIRECTIONS</div>
                    <h2>{initial.nav.find((n) => n.id === "directions")?.label ?? "찾아오시는 길"}</h2>
                    <p>
                      지도와 주소는 교회 정보의 연락처 주소로 보여요.{" "}
                      <button type="button" className="admin-inline-link" onClick={() => openSection("contact")}>주소 바꾸기</button>
                    </p>
                  </div>
                  <div className="admin-section-body">
                    <DirectionsEditor />
                  </div>
                </section>
              )}

              {activeSection === "banners" && <BannersEditor />}

              {activeSection === "home-order" && isTest && (
                <HomeDesignEditor
                  previewUrl={churchExistsOnServer && slug ? buildPreviewUrl(slug) : ""}
                  siteTemplate={siteTemplate}
                  saved={siteDesign}
                  savedOrder={homeSectionOrder}
                  pages={(() => {
                    // 홈 섹션마다 '홈에 표시'(hide:<섹션>, 끈 것만 저장)와 짝을 이루는 메뉴(페이지) 켜짐을 따로 둔다.
                    // 배너·빠른 이동은 메뉴가 없는 홈 전용 항목.
                    const navLabel = (id: string) => initial.nav.find((n) => n.id === id)?.label ?? id;
                    const home = (key: HomeSectionKey) => ({ on: !dBoards[`hide:${key}`], toggle: () => toggleBoardDraft(`hide:${key}`) });
                    const menu = (id: string) => ({ label: navLabel(id), on: dBoards[id] ?? true, toggle: () => toggleBoardDraft(id) });
                    return {
                      banner: { label: "상단 배너", home: home("banner") },
                      quick: { label: "빠른 이동", home: home("quick") },
                      events: { label: navLabel("schedule"), home: home("events"), menu: menu("schedule") },
                      worship: { label: navLabel("worship"), home: home("worship"), menu: menu("worship") },
                      sermons: { label: navLabel("sermons"), home: home("sermons"), menu: menu("sermons") },
                      news: { label: navLabel("notices"), home: home("news"), menu: menu("notices") },
                      gallery: { label: navLabel("gallery"), home: home("gallery"), menu: menu("gallery") },
                      pastor: { label: "담임목사 인사", home: home("pastor"), menu: menu("about") },
                      visit: {
                        label: navLabel("directions"),
                        home: home("visit"),
                        menu: { label: navLabel("directions"), on: !dBoards["hide:directions"], toggle: () => toggleBoardDraft("hide:directions") },
                      },
                    };
                  })()}
                  menuOnly={[
                    { key: "community", label: initial.nav.find((n) => n.id === "community")?.label ?? "교제", on: dBoards["community"] ?? true, toggle: () => toggleBoardDraft("community"), onOpen: () => openSection("page:community" as SectionKey) },
                    { key: "custom", label: customPage?.title?.trim() || "새 페이지", on: dCustomActive, toggle: toggleCustomPageDraft, onOpen: () => openSection("custom-page") },
                  ]}
                  saving={designSaving}
                  onApply={applySiteDesign}
                  refreshKey={previewRev}
                  extraDirty={logoDirty + menuDirty + quickDirty + customDirty}
                  onRevertExtra={revertDesignExtras}
                  previewSite={{ pages: Object.entries(dBoards).filter(([, on]) => on).map(([id]) => id), quick: dQuick, custom: dCustomActive }}
                  previewLogo={logoPreview || null}
                  previewBrandImage={brandImage || null}
                  onSectionSettings={(key) => {
                    if (key === "quick") { setExtDraft({ youtube: dQuick.youtube ?? "", instagram: dQuick.instagram ?? "" }); setQuickModal(true); return; }
                    if (key === "pastor") { setAboutModal(true); return; }
                    // 각 줄의 '내용 관리' → 그 페이지의 내용 편집 화면
                    const target: Partial<Record<HomeSectionKey, SectionKey>> = {
                      banner: "banners",
                      events: "page:schedule",
                      worship: "page:worship",
                      sermons: "page:sermons",
                      news: "page:notices",
                      gallery: "page:gallery",
                      visit: "directions",
                    };
                    const to = target[key];
                    if (to) openSection(to);
                  }}
                  settingsKeys={["banner", "quick", "events", "worship", "sermons", "news", "gallery", "pastor", "visit"]}
                  afterSlot={
                    <>
                    {/* 페이지가 없는 교회 기본 설정 — 색상·로고처럼 디자인 화면에서 바로 들어간다. */}
                    <section className="admin-section">
                      <div className="admin-section-head">
                        <div className="admin-section-eyebrow">CHURCH</div>
                        <h2>교회 정보</h2>
                      </div>
                      <div className="admin-section-body">
                        <ul className="admin-info-links">
                          {([
                            { key: "site", label: "기본 정보", desc: "교회 이름 · 서브도메인", missing: !siteRequiredFilled },
                            { key: "contact", label: "연락처", desc: "전화 · 이메일 · 주소", missing: !contactRequiredFilled },
                          ] as const).map((it) => (
                            <li key={it.key}>
                              <button type="button" className="admin-info-link" onClick={() => openSection(it.key)}>
                                <span className="admin-info-link-text">
                                  <strong>{it.label} <span className="required-mark" aria-label="필수">*</span></strong>
                                  <small>{it.missing ? "필수 입력이 남았어요" : it.desc}</small>
                                </span>
                                {it.missing && <span className="admin-v2-tab-dot" aria-hidden="true" />}
                                <Icon.chevR style={{ width: 16, height: 16 }} />
                              </button>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </section>
                    <section className="admin-section">
                      <div className="admin-section-head">
                        <div className="admin-section-eyebrow">LOGO</div>
                        <h2>로고</h2>
                      </div>
                      <div className="admin-section-body">
                        {(() => {
                          const preset = DENOMINATION_LOGOS.find((p) => p.url === logoPreview);
                          const isCustom = !!logoPreview && !preset;
                          return (
                            <>
                              <div className="admin-logo-mini-current">
                                <span className="admin-logo-mini-thumb">
                                  {logoPreview ? (
                                    // eslint-disable-next-line @next/next/no-img-element
                                    <img src={logoPreview} alt="" />
                                  ) : (
                                    <b>{(name || "교").slice(0, 1)}</b>
                                  )}
                                </span>
                                <span className="admin-logo-mini-name">
                                  <strong>{preset ? preset.label : isCustom ? "직접 올린 로고" : "로고 없음"}</strong>
                                  <small>{logoPreview ? "현재 로고" : "교회 이름만 표시됩니다"}</small>
                                </span>
                                <label className="btn btn-secondary admin-logo-mini-upload">
                                  <input type="file" accept="image/*" onChange={(e) => { const el = e.currentTarget; void onFileChange(e).then(() => { el.value = ""; }); }} disabled={logoUploading} />
                                  <Icon.image style={{ width: 14, height: 14 }} />
                                  {logoUploading ? "올리는 중…" : "내 로고 파일 올리기"}
                                </label>
                              </div>
                              <div className="admin-logo-mini-label">또는 교단 로고에서 선택</div>
                              <div className="admin-logo-mini" role="group" aria-label="교단 로고에서 선택">
                                {DENOMINATION_LOGOS.map((p) => {
                                  const selected = logoPreview === p.url;
                                  return (
                                    <button
                                      type="button"
                                      key={p.url}
                                      className={`admin-logo-mini-item ${selected ? "selected" : ""}`}
                                      onClick={() => { setLogoPreview(p.url); setLogoErr(""); }}
                                      aria-pressed={selected}
                                      aria-label={p.label}
                                      title={p.label}
                                    >
                                      {/* eslint-disable-next-line @next/next/no-img-element */}
                                      <img src={p.url} alt="" />
                                    </button>
                                  );
                                })}
                                <button
                                  type="button"
                                  className={`admin-logo-mini-item none ${logoPreview ? "" : "selected"}`}
                                  onClick={clearLogo}
                                  aria-pressed={!logoPreview}
                                  aria-label="로고 없음"
                                  title="로고 없음"
                                >
                                  <span aria-hidden="true">없음</span>
                                </button>
                              </div>
                            </>
                          );
                        })()}
                        {logoErr && <p className="form-hint" style={{ margin: "8px 0 0", color: "oklch(0.55 0.18 28)" }}>{logoErr}</p>}
                        {brandImageBlock}
                      </div>
                    </section>
                    </>
                  }
                />
              )}

              {activeSection === "home-order" && isTest && aboutModal && (
                <div className="admin-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="about-sub-title" onClick={() => setAboutModal(false)}>
                  <div className="admin-modal admin-quick-modal" onClick={(e) => e.stopPropagation()}>
                    <button type="button" className="admin-color-modal-close admin-quick-modal-close" aria-label="닫기" onClick={() => setAboutModal(false)}>×</button>
                    <h3 className="admin-modal-title" id="about-sub-title" style={{ marginBottom: 4 }}>교회 소개 세부 항목</h3>
                    <p className="form-hint" style={{ margin: "0 0 14px" }}>교회 소개 페이지에 보여줄 항목을 고릅니다. 담임목사 인사는 항상 표시됩니다.</p>
                    <ul className="admin-sub-toggles">
                      {([
                        { key: "vision", label: "비전", desc: "교회의 비전과 핵심 가치" },
                        { key: "history", label: "연혁", desc: "교회가 걸어온 길" },
                        { key: "staff", label: "섬김의 사람들", desc: "교역자와 섬기는 분들" },
                      ] as const).map((it) => {
                        const on = dBoards[`about-${it.key}`] ?? true;
                        return (
                          <li key={it.key} className={on ? "" : "off"}>
                            <div>
                              <strong>{it.label}</strong>
                              <small>{it.desc}</small>
                            </div>
                            <button type="button" className={`toggle ${on ? "on" : ""}`} onClick={() => setAboutSubDraft(it.key, !on)} aria-label={`${it.label} 표시`} aria-pressed={on} />
                          </li>
                        );
                      })}
                    </ul>
                    <div className="admin-modal-actions" style={{ marginTop: 18 }}>
                      <button type="button" className="btn btn-secondary" onClick={() => { setAboutModal(false); openSection("page:about" as SectionKey); }}>내용 편집</button>
                      <button type="button" className="btn btn-primary" onClick={() => setAboutModal(false)}>완료</button>
                    </div>
                  </div>
                </div>
              )}

              {activeSection === "home-order" && !isTest && (
                <SiteTemplateEditor value={siteTemplate} saving={templateSaving} onChange={(next) => void persistSiteTemplate(next)} />
              )}

              {activeSection === "home-order" && !isTest && (
                <HomeOrderEditor
                  order={homeSectionOrder}
                  activeKeys={(() => {
                    const keys: HomeSectionKey[] = ["banner"];
                    if (boards["schedule"]) keys.push("events");
                    if (
                      boards["worship"] || boards["sermons"] || boards["gallery"] || boards["directions"] ||
                      boards["notices"] || boards["schedule"] || boards["community"] ||
                      youtubeUrl?.trim() || instagramUrl?.trim()
                    ) keys.push("quick");
                    if (boards["worship"]) keys.push("worship");
                    if (boards["sermons"]) keys.push("sermons");
                    if (siteTemplate === "modern" && boards["notices"]) keys.push("news");
                    keys.push("visit", "pastor");
                    if (siteTemplate === "modern" && boards["gallery"]) keys.push("gallery");
                    return keys;
                  })()}
                  siteTemplate={siteTemplate}
                  onChange={(next) => void persistHomeSectionOrder(next)}
                />
              )}

              {activeSection === "home-order" && (() => {
                const MAX_QUICK = 4;
                // 테스트 교회(디자인 화면 모달)는 초안 값을 보여주고 초안에 모은다.
                const qKeys = isTest ? dQuick.keys : homeQuickLinks;
                const qCustom = isTest ? dQuick.custom : homeCustomLink;
                const qYoutube = isTest ? dQuick.youtube : youtubeUrl;
                const qInstagram = isTest ? dQuick.instagram : instagramUrl;
                const qBoards = isTest ? dBoards : boards;
                const selected = qKeys.length ? qKeys : DEFAULT_QUICK_LINK_KEYS;
                const isSel = (k: string) => selected.includes(k);
                const showQuickToast = (m: string) => {
                  setQuickLimitMsg(m);
                  window.setTimeout(() => setQuickLimitMsg(""), 2800);
                };
                const toggle = (k: string) => {
                  const set = new Set(selected);
                  if (set.has(k)) {
                    set.delete(k);
                  } else {
                    const def = QUICK_LINK_DEFS.find((d) => d.key === k);
                    // 커스텀 링크는 제목과 이동 주소를 먼저 저장해야 선택 가능
                    if (def?.kind === "custom" && !isCustomLinkReady(qCustom)) {
                      showQuickToast("커스텀 링크의 제목과 이동 주소를 아래에서 먼저 입력·저장해주세요.");
                      return;
                    }
                    // 유튜브/인스타는 주소가 없으면 선택 불가 — 연락처 메뉴에서 먼저 입력하도록 안내
                    if (def?.kind === "external") {
                      const hasUrl = def.external === "youtube" ? !!qYoutube?.trim() : !!qInstagram?.trim();
                      if (!hasUrl) {
                        showQuickToast(isTest ? `${def.title} 주소를 아래 칸에 먼저 입력·저장해주세요.` : `${def.title} 주소가 없습니다. ‘연락처’ 메뉴에서 ${def.title} 주소를 먼저 입력해주세요.`);
                        return;
                      }
                    }
                    if (set.size >= MAX_QUICK) {
                      showQuickToast(`바로가기는 최대 ${MAX_QUICK}개까지만 선택할 수 있습니다.`);
                      return;
                    }
                    set.add(k);
                  }
                  const next = QUICK_LINK_DEFS.filter((d) => set.has(d.key)).map((d) => d.key);
                  setQuick(next);
                };
                const availability = (key: string): string => {
                  const def = QUICK_LINK_DEFS.find((d) => d.key === key);
                  if (!def) return "";
                  if (def.kind === "custom") return isCustomLinkReady(qCustom) ? "" : "제목·이동 주소 입력 필요";
                  if (def.kind === "external") {
                    const has = def.external === "youtube" ? !!qYoutube?.trim() : !!qInstagram?.trim();
                    return has ? "" : (def.external === "youtube" ? "유튜브 주소 입력 필요" : "인스타그램 주소 입력 필요");
                  }
                  return def.pageId && qBoards[def.pageId] ? "" : "페이지를 켜야 노출";
                };
                const inner = (
                  <div style={isTest ? undefined : { marginTop: 28, paddingTop: 24, borderTop: "1px solid var(--line)" }}>
                    <h3 style={{ margin: "0 0 4px", fontSize: 16 }}>홈 바로가기 <span style={{ color: "var(--muted)", fontSize: 12, fontWeight: 400 }}>(최대 {MAX_QUICK}개 · {selected.length}/{MAX_QUICK})</span></h3>
                    <p className="form-hint" style={{ marginBottom: 14 }}>
                      홈 메인에 노출할 바로가기 항목을 최대 {MAX_QUICK}개까지 선택하세요. 선택해도 해당 페이지가 꺼져 있거나 URL이 없으면 노출되지 않습니다.
                    </p>
                    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                      {QUICK_LINK_DEFS.map((d) => {
                        const sel = isSel(d.key);
                        const note = availability(d.key);
                        const checkbox = (
                          <span
                            aria-hidden="true"
                            style={{
                              width: 18, height: 18, borderRadius: 5, flexShrink: 0,
                              display: "grid", placeItems: "center", fontSize: 12, color: "#fff",
                              background: sel ? "var(--accent)" : "transparent",
                              border: `1.5px solid ${sel ? "var(--accent)" : "var(--line)"}`,
                            }}
                          >
                            {sel ? "✓" : ""}
                          </span>
                        );
                        const labelBlock = (
                          <div style={{ flex: 1 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                              <strong>{d.kind === "custom" && qCustom?.title ? `${d.title} · ${qCustom.title}` : d.title}</strong>
                              {note && <span style={{ color: "var(--muted)", fontSize: 11.5 }}>· {note}</span>}
                            </div>
                            <div style={{ color: "var(--muted)", fontSize: 12 }}>{d.desc}</div>
                          </div>
                        );

                        // 테스트 교회: 유튜브·인스타그램은 같은 카드 안에서 주소를 입력·저장한다(연락처 화면을 오가지 않게).
                        if (isTest && d.kind === "external") {
                          const which = d.external === "youtube" ? "youtube" : "instagram";
                          const savedUrl = (which === "youtube" ? qYoutube : qInstagram)?.trim() ?? "";
                          const draftUrl = extDraft[which].trim();
                          return (
                            <div
                              key={d.key}
                              className="admin-banner-card"
                              style={{ flexDirection: "column", alignItems: "stretch", gap: 0, padding: 0, borderColor: sel ? "var(--accent)" : undefined }}
                            >
                              <button
                                type="button"
                                onClick={() => toggle(d.key)}
                                style={{ display: "flex", alignItems: "center", gap: 12, padding: "14px 16px", textAlign: "left", cursor: "pointer", background: "none", border: 0, font: "inherit", color: "inherit", width: "100%" }}
                              >
                                {checkbox}
                                {labelBlock}
                              </button>
                              <div className="admin-quick-url">
                                <input
                                  type="url"
                                  inputMode="url"
                                  maxLength={2000}
                                  aria-label={`${d.title} 주소`}
                                  value={extDraft[which]}
                                  onChange={(e) => setExtDraft((x) => ({ ...x, [which]: e.target.value }))}
                                  placeholder={which === "youtube" ? "https://www.youtube.com/@yourchurch" : "https://www.instagram.com/yourchurch"}
                                />
                                <button
                                  type="button"
                                  className="btn btn-secondary"
                                  disabled={draftUrl === savedUrl}
                                  onClick={() => {
                                    const set = new Set(selected);
                                    // 주소를 넣으면 자리가 있을 때 바로 선택하고, 비우면 바로가기에서 뺀다.
                                    if (draftUrl) { if (!set.has(d.key) && set.size < MAX_QUICK) set.add(d.key); }
                                    else set.delete(d.key);
                                    const nextKeys = QUICK_LINK_DEFS.filter((x) => set.has(x.key)).map((x) => x.key);
                                    setQuick(nextKeys, qCustom, { [which]: draftUrl || null });
                                  }}
                                >
                                  저장
                                </button>
                              </div>
                            </div>
                          );
                        }

                        if (d.kind !== "custom") {
                          return (
                            <button
                              key={d.key}
                              type="button"
                              onClick={() => toggle(d.key)}
                              className="admin-banner-card"
                              style={{ textAlign: "left", cursor: "pointer", borderColor: sel ? "var(--accent)" : undefined }}
                            >
                              {checkbox}
                              {labelBlock}
                            </button>
                          );
                        }

                        // 커스텀 링크: 같은 카드 안에 선택 행 + 제목·설명·이동 주소 입력 폼을 함께 둔다.
                        const draftReady = !!customDraft.title.trim() && !!customDraft.url.trim();
                        return (
                          <div
                            key={d.key}
                            className="admin-banner-card"
                            style={{ flexDirection: "column", alignItems: "stretch", gap: 0, padding: 0, borderColor: sel ? "var(--accent)" : undefined }}
                          >
                            <button
                              type="button"
                              onClick={() => toggle(d.key)}
                              style={{ display: "flex", alignItems: "center", gap: 12, padding: "14px 16px", textAlign: "left", cursor: "pointer", background: "none", border: 0, font: "inherit", color: "inherit", width: "100%" }}
                            >
                              {checkbox}
                              {labelBlock}
                            </button>
                            <div style={{ borderTop: "1px solid var(--line)", padding: "14px 16px 16px", display: "flex", flexDirection: "column", gap: 10 }}>
                              <div className="form-row full">
                                <label htmlFor="custom-link-title">제목 <span style={{ color: "var(--accent)" }}>*</span></label>
                                <input
                                  id="custom-link-title"
                                  type="text"
                                  maxLength={40}
                                  value={customDraft.title}
                                  onChange={(e) => setCustomDraft((c) => ({ ...c, title: e.target.value }))}
                                  placeholder="예: 새가족 등록"
                                />
                              </div>
                              <div className="form-row full">
                                <label htmlFor="custom-link-desc">설명</label>
                                <input
                                  id="custom-link-desc"
                                  type="text"
                                  maxLength={120}
                                  value={customDraft.desc}
                                  onChange={(e) => setCustomDraft((c) => ({ ...c, desc: e.target.value }))}
                                  placeholder="예: 처음 오신 분은 여기서 등록해주세요"
                                />
                              </div>
                              <div className="form-row full">
                                <label htmlFor="custom-link-url">이동 주소 <span style={{ color: "var(--accent)" }}>*</span></label>
                                <input
                                  id="custom-link-url"
                                  type="url"
                                  inputMode="url"
                                  maxLength={2000}
                                  value={customDraft.url}
                                  onChange={(e) => setCustomDraft((c) => ({ ...c, url: e.target.value }))}
                                  placeholder="https://forms.gle/xxxx"
                                />
                              </div>
                              <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                                <button
                                  type="button"
                                  className="btn btn-primary"
                                  disabled={!draftReady}
                                  onClick={() => {
                                    const next: HomeCustomLink = {
                                      title: customDraft.title.trim(),
                                      desc: customDraft.desc.trim(),
                                      url: customDraft.url.trim(),
                                    };
                                    // 저장과 동시에 아직 선택 전이면(자리 여유가 있을 때) 커스텀 항목을 바로가기에 추가한다.
                                    const set = new Set(selected);
                                    if (!set.has("custom") && set.size < MAX_QUICK) set.add("custom");
                                    const nextKeys = QUICK_LINK_DEFS.filter((x) => set.has(x.key)).map((x) => x.key);
                                    setQuick(nextKeys, next);
                                    setCustomSaveMsg(isTest ? "반영했습니다. ‘홈페이지에 적용’을 누르면 공개됩니다." : set.has("custom") ? "저장했습니다. 홈 바로가기에 노출됩니다." : "저장했습니다.");
                                    window.setTimeout(() => setCustomSaveMsg(""), 2800);
                                  }}
                                >
                                  저장
                                </button>
                                {qCustom && (
                                  <button
                                    type="button"
                                    className="btn btn-ghost"
                                    onClick={() => {
                                      if (!confirm("커스텀 링크를 삭제할까요? 홈 바로가기에서도 제외됩니다.")) return;
                                      setCustomDraft({ title: "", desc: "", url: "" });
                                      const nextKeys = selected.filter((k) => k !== "custom");
                                      setQuick(nextKeys, null);
                                      setCustomSaveMsg("삭제했습니다.");
                                      window.setTimeout(() => setCustomSaveMsg(""), 2800);
                                    }}
                                  >
                                    삭제
                                  </button>
                                )}
                                {customSaveMsg && <span style={{ fontSize: 12.5, color: "var(--muted)" }}>{customSaveMsg}</span>}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
                // 기존 교회는 화면 아래에 그대로, 테스트 교회는 섹션 목록의 '빠른 이동 설정'으로 여는 모달 안에 보여준다.
                if (!isTest) return inner;
                if (!quickModal) return null;
                return (
                  <div className="admin-modal-backdrop" role="dialog" aria-modal="true" aria-label="빠른 이동 설정" onClick={() => setQuickModal(false)}>
                    <div className="admin-modal admin-quick-modal" onClick={(e) => e.stopPropagation()}>
                      <button type="button" className="admin-color-modal-close admin-quick-modal-close" aria-label="닫기" onClick={() => setQuickModal(false)}>×</button>
                      {inner}
                      <div className="admin-modal-actions" style={{ marginTop: 18 }}>
                        <button type="button" className="btn btn-primary" onClick={() => setQuickModal(false)}>완료</button>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {activeSection === "custom-page" && (
                <CustomPageEditor page={customPage} onSaved={(saved) => setCustomPage(saved)} />
              )}

              {activeSection === "billing" && (
                <section className="admin-section">
                  <div className="admin-section-head">
                    <div className="admin-section-eyebrow">BILLING</div>
                    <h2>결제 · 입금 계좌</h2>
                    <p>아래 계좌로 입금해주시면 사이트 운영이 연장됩니다.</p>
                  </div>
                  <div className="admin-section-body">
                    <PaymentAccountCard />
                  </div>
                </section>
              )}

              {activeSection === "export" && <ChurchExportPanel />}

              {activeSection === "worship-ppt" && slug && (
                <WorshipPptEditor key={slug} churchKey={slug} colors={siteDesign?.colors ?? { main: "#1f3a5f", point: "#3b82c4" }} />
              )}

              {/* 주보 만들기 - 임시 숨김
              {activeSection === "bulletin" && <BulletinEditor />}
              */}


              {/* 구독 미활성(결제·무료체험 없음) 상태에서 성도관리 섹션에 있으면 에디터 대신 결제 안내 표시 */}
              {inSaintsSection && saintsLocked && (
                <section className="admin-section">
                  <div className="admin-section-head">
                    <div className="admin-section-eyebrow">MEMBERS</div>
                    <h2>결제 후 이용할 수 있습니다</h2>
                    <p>성도관리·재정 관리는 무료 체험 중이거나 결제된 교회만 이용할 수 있습니다. 아래 계좌로 입금해주시면 이용이 가능합니다.</p>
                  </div>
                  <div className="admin-section-body">
                    <PaymentAccountCard />
                  </div>
                </section>
              )}

              {activeSection === "members" && !saintsLocked && <MembersEditor />}

              {activeSection === "saints-roster" && !saintsLocked && (
                <SaintsEditor
                  focusSaintId={saintFocusId}
                  onFocusConsumed={() => setSaintFocusId(null)}
                  onOpenVisitation={(visitationId, saintId) => {
                    setVisitationFocusId(visitationId);
                    setVisitationReturnSaintId(saintId);
                    openSection("visitations");
                  }}
                />
              )}

              {activeSection === "visitations" && !saintsLocked && (
                <VisitationsEditor
                  focusId={visitationFocusId}
                  onFocusConsumed={() => setVisitationFocusId(null)}
                  onBackToOrigin={
                    visitationReturnSaintId != null
                      ? () => {
                          const sid = visitationReturnSaintId;
                          setVisitationReturnSaintId(null);
                          setSaintFocusId(sid);
                          openSection("saints-roster");
                        }
                      : undefined
                  }
                />
              )}

              {activeSection === "attendance" && !saintsLocked && <AttendanceEditor />}

              {activeSection === "finance" && !saintsLocked && <FinanceEditor />}

              {activePage && activePageItem && (
                <div className="admin-page-editor">
                  <div className="admin-page-editor-head">
                    <div className="admin-section-eyebrow">PAGE</div>
                    <h1>{activePageItem.label}</h1>
                    <p>
                      {BOARD_DESCRIPTIONS[activePage] ?? activePageItem.href} · {isTest ? "노출 여부는 디자인의 메뉴 구성에서 바꿀 수 있습니다." : "좌측 토글로 이 페이지의 노출 여부를 제어할 수 있습니다."}
                    </p>
                  </div>

                  {activePage === "worship" && (
                    <WorshipEditor onChanged={refreshRequiredStatus} optional={isTest} />
                  )}

                  {activePage === "notices" && <NoticesEditor />}

                  {activePage === "schedule" && <ScheduleEditor />}

                  {activePage === "about" && (
                    <AboutEditor
                      visibility={{
                        vision: boards["about-vision"] ?? true,
                        history: boards["about-history"] ?? true,
                        staff: boards["about-staff"] ?? true,
                      }}
                      onToggleVisibility={setAboutSubSection}
                      onChanged={refreshRequiredStatus}
                      optional={isTest}
                    />
                  )}

                  {activePage === "sermons" && (
                    <SermonsEditor
                      live={{
                        liveUrl,
                        isLive,
                        saving: liveSaving,
                        onChangeUrl: (u) => setLiveUrl(u),
                        onPersist: persistLive,
                      }}
                    />
                  )}

                  {activePage === "gallery" && <GalleryEditor />}

                  {activePage === "community" && <CommunityEditor />}

                  {activePage !== "worship" &&
                    activePage !== "notices" &&
                    activePage !== "schedule" &&
                    activePage !== "about" &&
                    activePage !== "sermons" &&
                    activePage !== "gallery" &&
                    activePage !== "community" && (
                      <section className="admin-section admin-section-empty">
                        <div className="admin-section-head">
                          <h2>설정 준비 중</h2>
                          <p>이 페이지의 상세 설정 폼은 곧 추가됩니다. 지금은 사이드바의 토글로 페이지 노출 여부만 변경할 수 있습니다.</p>
                        </div>
                      </section>
                    )}
                </div>
              )}

            </div>
          </div>
        </form>
      </main>

      {pptIntro && (
        <div className="admin-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="ppt-intro-title" onClick={() => closePptIntro(false)}>
          <div className="admin-modal admin-ppt-intro" onClick={(e) => e.stopPropagation()}>
            <span className="admin-sidebar-pill new">새 기능</span>
            <h3 className="admin-modal-title" id="ppt-intro-title">주보만 올리면 예배 PPT가 만들어져요</h3>
            <p className="form-hint">이번 주 주보를 PDF나 사진으로 올려 주세요. 예배 순서를 읽어 슬라이드를 만들고, 성경 본문도 자동으로 넣어 드려요.</p>
            <ol className="admin-ppt-intro-steps">
              <li><strong>주보 올리기</strong><span>PDF · 사진</span></li>
              <li><strong>디자인 고르기</strong><span>템플릿 선택</span></li>
              <li><strong>PPT 받기</strong><span>바로 예배에 사용</span></li>
            </ol>
            <div className="admin-modal-actions">
              <button type="button" className="btn btn-secondary" onClick={() => closePptIntro(false)}>나중에</button>
              <button type="button" className="btn btn-primary" onClick={() => closePptIntro(true)}>지금 만들어 보기</button>
            </div>
          </div>
        </div>
      )}

      {/* 모바일 전용 바텀 네비게이션. 데스크톱에서는 CSS로 숨김. */}
      {isTest && (
        <nav className="admin-bottom-nav admin-bottom-nav-v2" aria-label="모바일 메뉴">
          {areaMeta.map((a) => {
            const AreaIcon = Icon[a.icon];
            return (
              <button
                key={a.key}
                type="button"
                className={`admin-bottom-nav-item ${areaV2 === a.key ? "active" : ""}`}
                onClick={() => { selectArea(a.key); scrollToTop(); }}
              >
                <AreaIcon />
                <span>{a.short ?? a.label}</span>
                {a.key === "ppt" && showPptNew && <span className="admin-bottom-nav-new">NEW</span>}
              </button>
            );
          })}
        </nav>
      )}

      {!isTest && (
        <nav className="admin-bottom-nav" aria-label="모바일 메뉴">
          <button
            type="button"
            className={`admin-bottom-nav-item ${activeSection !== "settings" && navGroup === "home" ? "active" : ""}`}
            onClick={() => { selectNavGroup("home"); scrollToTop(); }}
          >
            <Icon.home />
            <span>홈페이지 설정</span>
          </button>
          <button
            type="button"
            className={`admin-bottom-nav-item ${activeSection !== "settings" && navGroup === "saints" ? "active" : ""}`}
            onClick={() => { selectNavGroup("saints"); scrollToTop(); }}
          >
            <Icon.users />
            <span>성도관리</span>
          </button>
          <button
            type="button"
            className={`admin-bottom-nav-item ${activeSection === "settings" ? "active" : ""}`}
            onClick={() => { setActiveSection("settings"); setMobileDetail(false); scrollToTop(); }}
          >
            <Icon.gear />
            <span>설정</span>
          </button>
        </nav>
      )}

      {modal && (
        <div
          className="admin-modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => setModal(null)}
        >
          <div className="admin-modal" onClick={(e) => e.stopPropagation()}>
            {modal === "required" ? (
              <>
                <h3 className="admin-modal-title">필수 정보가 부족합니다</h3>
                <p className="admin-modal-body">
                  필수 항목(<strong>기본정보</strong>·<strong>연락처</strong>{!isTest && <>·<strong>교회 소개</strong>·<strong>예배 안내</strong></>})이 모두 입력되어야 사이트를 운영할 수 있습니다.
                </p>
                <div className="admin-modal-actions">
                  <button type="button" className="btn btn-primary" onClick={() => setModal(null)}>
                    닫기
                  </button>
                </div>
              </>
            ) : (
              <>
                <h3 className="admin-modal-title">결제가 필요합니다</h3>
                <p className="admin-modal-body">
                  무료 체험이 종료되었거나 결제 정보가 없습니다. 아래 계좌로 입금해주시면 사이트 운영이 연장됩니다.
                </p>
                <PaymentAccountCard />
                <div className="admin-modal-actions">
                  <button type="button" className="btn btn-primary" onClick={() => setModal(null)}>
                    확인
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
