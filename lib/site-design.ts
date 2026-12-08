import type { HomeCustomLink } from "@/lib/quick-links";
import type { CSSProperties } from "react";
import { resolveTemplateId } from "@/components/templates/meta";
import { HOME_SECTION_LABELS, normalizeHomeSectionOrder, type HomeSectionKey } from "@/lib/home-sections";

// 공개 홈페이지 '디자인 설정' — 섹션별 디자인(기본/모던) + 메인·포인트 색.
// 서버 onchurch_churches.site_design(jsonb) 에 그대로 저장되며, null 이면 미설정이다.
//
// 미설정(null) 교회는 기존처럼 site_template(기본/모던) 홈을 통째로 렌더한다 — 기존 교회에 영향 없음.
// 설정이 있는 교회만 섹션마다 기본/모던 구현을 골라 섞어 렌더한다(components/templates/mixed-home.tsx).

export type SectionDesignId = "default" | "modern" | "carousel" | "image-card" | "timeline" | "card" | "list" | "magazine" | "map-card";

export type SiteDesignColors = { main: string; point: string };

export type SiteDesign = {
  colors: SiteDesignColors | null;
  sections: Partial<Record<HomeSectionKey, SectionDesignId>>;
};

// 관리자 미리보기용: 저장 전 초안을 쿼리로 넘길 때 섹션 순서까지 함께 싣는다.
// 관리자 디자인 화면 초안. 디자인·순서 외에 메뉴 켜기/끄기(pages)·빠른 이동(quick)·자유 페이지 공개(custom)도 저장 전 미리보기에 반영한다.
export type DesignPreviewSite = {
  pages: string[];
  quick: { keys: string[]; custom: HomeCustomLink | null; youtube: string | null; instagram: string | null };
  custom: boolean;
};
export type SiteDesignPreview = SiteDesign & { order?: string[]; site?: DesignPreviewSite };

export const SECTION_DESIGN_IDS: readonly SectionDesignId[] = ["default", "modern"] as const;

// 추천 조합 — 관리자 '메뉴 · 홈 구성'의 '추천' 버튼과 디자인 고르기의 '베스트' 표시, 신규 가입 교회의 기본값.
// 서버 artinfo-server onchurch-site-design.ts 의 RECOMMENDED_SITE_TEMPLATE · RECOMMENDED_SITE_DESIGN 과 맞춰 둔다(2026-12-08, 온교회 데모 조합).
export const RECOMMENDED_SITE_TEMPLATE = "modern";
export const RECOMMENDED_SECTIONS: Record<HomeSectionKey, SectionDesignId> = {
  banner: "modern",
  quick: "image-card",
  worship: "modern",
  sermons: "magazine",
  news: "modern",
  pastor: "modern",
  gallery: "magazine",
  events: "modern",
  visit: "modern",
};

// 섹션별로 고를 수 있는 디자인. 모든 섹션에 기본·모던 구현이 있고, 일부 섹션은 기본 템플릿 기반의 추가 모양이 있다.
export const SECTION_DESIGN_LABELS: Record<SectionDesignId, string> = {
  default: "기본", modern: "모던", carousel: "갤러리", "image-card": "이미지 카드",
  timeline: "요일 타임라인", card: "카드", list: "목록", magazine: "매거진", "map-card": "지도 + 정보 카드",
};

export function sectionDesignOptions(key: HomeSectionKey): readonly SectionDesignId[] {
  if (key === "banner") return [...SECTION_DESIGN_IDS, "carousel"];
  if (key === "quick") return [...SECTION_DESIGN_IDS, "image-card"];
  if (key === "worship") return [...SECTION_DESIGN_IDS, "timeline"];
  if (key === "sermons") return [...SECTION_DESIGN_IDS, "magazine"];
  if (key === "news") return [...SECTION_DESIGN_IDS, "card", "list"];
  if (key === "gallery") return [...SECTION_DESIGN_IDS, "magazine"];
  if (key === "visit") return [...SECTION_DESIGN_IDS, "map-card"];
  return SECTION_DESIGN_IDS;
}

export function sectionDesignLabel(_key: HomeSectionKey, id: SectionDesignId): string {
  return SECTION_DESIGN_LABELS[id];
}

const HEX = /^#[0-9a-f]{6}$/;

function normalizeHex(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim().toLowerCase();
  return HEX.test(s) ? s : null;
}

// 서버 저장값·미리보기 쿼리 등 외부 입력을 안전한 형태로 정리한다. 설정이 하나도 없으면 null.
export function normalizeSiteDesign(input: unknown): SiteDesign | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const raw = input as { colors?: unknown; sections?: unknown };
  let colors: SiteDesignColors | null = null;
  if (raw.colors && typeof raw.colors === "object") {
    const c = raw.colors as { main?: unknown; point?: unknown };
    const main = normalizeHex(c.main);
    const point = normalizeHex(c.point);
    if (main && point) colors = { main, point };
  }
  const sections: Partial<Record<HomeSectionKey, SectionDesignId>> = {};
  if (raw.sections && typeof raw.sections === "object" && !Array.isArray(raw.sections)) {
    for (const [k, v] of Object.entries(raw.sections as Record<string, unknown>)) {
      if (!Object.hasOwn(HOME_SECTION_LABELS, k)) continue;
      const key = k as HomeSectionKey;
      // 말씀 '최신 설교 크게'(featured)는 매거진형으로 바뀌었다(2026-12-05). 저장된 값은 매거진으로 읽는다.
      const value = key === "sermons" && v === "featured" ? "magazine" : v;
      const id = sectionDesignOptions(key).find((option) => option === value);
      if (id) sections[key] = id;
    }
  }
  if (!colors && Object.keys(sections).length === 0) return null;
  return { colors, sections };
}

// 템플릿이 기본이면 모든 섹션 기본, 모던이면 모든 섹션 모던 — 설정이 없을 때의 섹션별 기본값.
export function baseSectionDesign(siteTemplate: string | null | undefined): SectionDesignId {
  return resolveTemplateId(siteTemplate) === "modern" ? "modern" : "default";
}

export function resolveSectionDesign(design: SiteDesign | null, siteTemplate: string | null | undefined, key: HomeSectionKey): SectionDesignId {
  return design?.sections[key] ?? baseSectionDesign(siteTemplate);
}

// 섞어 렌더할 때의 섹션 순서. 두 템플릿의 합집합(모던 목록이 상위집합)을 기준으로 정규화한다.
export function mixedSectionOrder(order: string[] | null | undefined): HomeSectionKey[] {
  return normalizeHomeSectionOrder(order, "modern");
}

// 메인·포인트 색을 두 템플릿의 CSS 변수로 풀어 쓴다.
// 기본 템플릿: :root 의 --primary/--accent 계열. 모던 템플릿: .chc-root 가 --site-* 를 읽도록 globals.css 에 폴백을 둔다.
export function siteColorVars(colors: SiteDesignColors): CSSProperties & Record<`--${string}`, string> {
  const { main, point } = colors;
  return {
    "--primary": main,
    "--primary-deep": `color-mix(in oklab, ${main} 78%, black)`,
    "--primary-soft": `color-mix(in oklab, ${main} 85%, white)`,
    "--accent": point,
    "--accent-glow": `color-mix(in oklab, ${point} 65%, white)`,
    "--site-main": main,
    "--site-point": point,
    "--site-point-hover": `color-mix(in oklab, ${point} 85%, black)`,
    "--site-point-soft": `color-mix(in oklab, ${point} 10%, white)`,
  } as CSSProperties & Record<`--${string}`, string>;
}

// 관리자 추천 색조합. 밝은 → 중간 → 어두운 순서로 묶어 보여준다.
// 메인은 흰 글자가 올라가는 배경·제목에 쓰이므로 밝은 조합도 흰 글자가 읽히는 명도까지만 밝힌다.
// navy 는 기본 템플릿, slate 는 모던 템플릿의 원래 색과 같다.
export type SiteColorTone = "bright" | "medium" | "dark";
export const SITE_COLOR_TONE_LABELS: Record<SiteColorTone, string> = { bright: "밝은 조합", medium: "차분한 조합", dark: "어두운 조합" };
export const SITE_COLOR_PRESETS: { id: string; label: string; main: string; point: string; tone: SiteColorTone }[] = [
  { id: "sky", label: "스카이 · 민트", main: "#2b78c2", point: "#22a699", tone: "bright" },
  { id: "teal", label: "청록 · 코랄", main: "#137a74", point: "#e8674a", tone: "bright" },
  { id: "green", label: "그린 · 라임", main: "#2a8250", point: "#7fae2f", tone: "bright" },
  { id: "coral", label: "코랄 · 네이비", main: "#cc4d37", point: "#2d4a6b", tone: "bright" },
  { id: "rose", label: "로즈 · 플럼", main: "#c2476b", point: "#7b3f73", tone: "bright" },
  { id: "violet", label: "바이올렛 · 핑크", main: "#6d4fc2", point: "#d9578f", tone: "bright" },
  { id: "royal", label: "로열블루 · 옐로", main: "#2452a6", point: "#d99a1c", tone: "medium" },
  { id: "navy", label: "네이비 · 스카이", main: "#1f3a5f", point: "#3b82c4", tone: "medium" },
  { id: "forest", label: "딥그린 · 골드", main: "#1f4d3a", point: "#c69a3c", tone: "medium" },
  { id: "wine", label: "버건디 · 로즈", main: "#5e1f2e", point: "#c0586e", tone: "medium" },
  { id: "brown", label: "브라운 · 베이지", main: "#5a4030", point: "#b08a5c", tone: "medium" },
  { id: "plum", label: "플럼 · 라벤더", main: "#4a2a5e", point: "#8f72cc", tone: "medium" },
  { id: "slate", label: "슬레이트 · 블루", main: "#14283d", point: "#1e3a5f", tone: "dark" },
  { id: "midnight", label: "미드나잇 · 민트", main: "#0f1f33", point: "#2fa896", tone: "dark" },
  { id: "charcoal", label: "차콜 · 오렌지", main: "#2c2f36", point: "#d9742a", tone: "dark" },
  { id: "black", label: "블랙 · 골드", main: "#16181d", point: "#b8923c", tone: "dark" },
];

// 미리보기 쿼리(?design=) 직렬화. 관리자 초안을 공개 홈에 넘겨 저장 없이 렌더한다.
export function encodeDesignPreview(preview: SiteDesignPreview): string {
  return encodeURIComponent(JSON.stringify(preview));
}

export function decodeDesignPreview(raw: string | string[] | undefined): { design: SiteDesign | null; order: string[] | null; site: DesignPreviewSite | null } | null {
  const s = Array.isArray(raw) ? raw[0] : raw;
  if (!s) return null;
  try {
    const parsed = JSON.parse(s) as { order?: unknown; site?: unknown };
    const design = normalizeSiteDesign(parsed);
    const order = Array.isArray(parsed.order) ? parsed.order.filter((k): k is string => typeof k === "string") : null;
    return { design, order, site: parseDesignPreviewSite(parsed.site) };
  } catch {
    return null;
  }
}

export function parseDesignPreviewSite(raw: unknown): DesignPreviewSite | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as { pages?: unknown; quick?: unknown; custom?: unknown };
  if (!Array.isArray(r.pages)) return null;
  const q = (r.quick && typeof r.quick === "object" ? r.quick : {}) as { keys?: unknown; custom?: unknown; youtube?: unknown; instagram?: unknown };
  const str = (v: unknown) => (typeof v === "string" ? v : null);
  const c = q.custom && typeof q.custom === "object" ? (q.custom as Record<string, unknown>) : null;
  return {
    pages: r.pages.filter((k): k is string => typeof k === "string"),
    quick: {
      keys: Array.isArray(q.keys) ? q.keys.filter((k): k is string => typeof k === "string") : [],
      custom: c && typeof c.title === "string" && typeof c.url === "string" ? { title: c.title, desc: typeof c.desc === "string" ? c.desc : "", url: c.url } : null,
      youtube: str(q.youtube),
      instagram: str(q.instagram),
    },
    custom: r.custom !== false,
  };
}
