import { Suspense, type CSSProperties, type ReactNode } from "react";
import { withSampleContent } from "@/lib/site-sample";
import Link from "next/link";
import Image from "next/image";
import { fetchLiveStatus, type PublicChurch } from "@/lib/public-site";
import { LiveBadge } from "@/components/live-badge";
import { Icon } from "@/components/icons";
import { LightRays, Mesh, Rings } from "@/components/decorative";
import { SermonFeatureGrid } from "@/components/sermon-feature-grid";
import { TopBanner } from "@/components/top-banner";
import { Reveal } from "@/components/reveal";
import type { Sermon } from "@/lib/types";
import { isHomeSectionHidden, normalizeHomeSectionOrder, type HomeSectionKey } from "@/lib/home-sections";
import { QUICK_LINK_DEFS, DEFAULT_QUICK_LINK_KEYS, quickLinkImageSrc, quickLinkLabels, isCustomLinkReady, normalizeCustomLinkUrl } from "@/lib/quick-links";
import { type Lang, pick } from "@/lib/i18n";
import { GoogleMap } from "@/components/google-map";
import { CopyAddressButton } from "@/components/copy-address-button";
import type { SectionDesignId } from "@/lib/site-design";

const GRAD_CYCLE: Sermon["grad"][] = ["ph-grad-1", "ph-grad-2", "ph-grad-3", "ph-grad-4"];

type PublicBanner = {
  id: number | null;
  title: string;
  description: string | null;
  imageUrl: string | null;
  videoUrl: string | null;
  linkUrl: string | null;
  isDefault: boolean;
};

type PublicNotice = {
  id: number;
  category: string | null;
  title: string;
  content?: string | null;
  author?: string | null;
  isPinned?: boolean;
  publishedAt: string | null;
  createdAt: string;
};

type PublicNoticeCategory = { id: number; name: string; sortOrder: number; isActive: boolean; isAll: boolean };
type GalleryGroup = { groupKey: string; title: string; date: string | null; coverUrl: string | null; grad: string | null; count: number };

type PublicEvent = {
  id: number;
  title: string;
  description: string | null;
  location: string | null;
  startAt: string;
  endAt: string | null;
  isAllDay: boolean;
};

type PublicWorshipService = {
  id: number;
  tag: "WEEK" | "DAILY";
  name: string;
  time: string;
  meta: string | null;
  isFeatured: boolean;
};

type PublicSermon = {
  id: number;
  seriesId: number | null;
  title: string;
  pastor: string | null;
  date: string | null;
  duration: string | null;
  videoUrl: string | null;
  isFeatured: boolean;
};

type PublicSermonSeries = { id: number; name: string };

type PublicPastor = {
  id: number;
  name: string;
  role: string | null;
  eng: string | null;
  message: string | null;
  photoUrl: string | null;
} | null;

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "https://api-artinfokorea.com";

async function fetchJson<T>(path: string, fallback: T): Promise<T> {
  // 관리자 디자인 미리보기에서는 비어 있는 응답을 예시 콘텐츠로 바꾼다(공개 홈에는 영향 없음).
  try {
    const res = await fetch(`${API_BASE}${path}`, { cache: "no-store" });
    if (!res.ok) return withSampleContent(API_BASE, path, fallback);
    const body = await res.json();
    return withSampleContent(API_BASE, path, (body?.item ?? fallback) as T);
  } catch {
    return withSampleContent(API_BASE, path, fallback);
  }
}

// 서버 렌더링 시 런타임 로컬 타임존(보통 UTC)이 아니라 한국 시간(KST) 기준으로 시각을 표시해야 한다.
const SEOUL_TZ = "Asia/Seoul";

function seoulParts(iso: string): { year: number; month: number; day: number; hours: number; minutes: number } | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: SEOUL_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(d).reduce<Record<string, string>>((acc, p) => {
    acc[p.type] = p.value;
    return acc;
  }, {});
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hours: parts.hour === "24" ? 0 : Number(parts.hour),
    minutes: Number(parts.minute),
  };
}

function dateParts(iso: string | null, fallbackIso: string): { day: string; mon: string } {
  const p = seoulParts(iso ?? fallbackIso);
  if (!p) return { day: "—", mon: "—" };
  const months = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
  return { day: String(p.day).padStart(2, "0"), mon: months[p.month - 1] };
}

// 일정 페이지가 해당 일정의 월(KST 기준)을 바로 열도록 넘길 쿼리스트링(?ym=YYYY-MM).
function schedulePath(basePath: string, iso: string): string {
  const p = seoulParts(iso);
  if (!p) return basePath;
  return `${basePath}?ym=${p.year}-${String(p.month).padStart(2, "0")}`;
}

// ------ Streaming sections ------

async function TopBannerSection({ slug, layout }: { slug: string; layout?: "standard" | "carousel" }) {
  const data = await fetchJson<{ banners: PublicBanner[] }>(`/onchurch/sites/${slug}/banners`, { banners: [] });
  return <TopBanner banners={data.banners} layout={layout} />;
}

function pickUpcoming(events: PublicEvent[]): PublicEvent[] {
  // "현재 시각 이후로 가장 가까운 일정"부터. 이미 시작 시각이 지난 일정은 제외.
  const cutoff = Date.now();
  return events
    .filter((e) => {
      const ref = new Date(e.startAt);
      if (Number.isNaN(ref.getTime())) return false;
      // 종일 일정은 그 날 하루 동안은 계속 다가오는 일정으로 노출.
      if (e.isAllDay) ref.setHours(23, 59, 59, 999);
      return ref.getTime() >= cutoff;
    })
    .sort((a, b) => new Date(a.startAt).getTime() - new Date(b.startAt).getTime());
}

async function HeroFeaturedEventSection({ slug, url, churchName, lang }: { slug: string; url: (p: string) => string; churchName: string; lang: Lang }) {
  const data = await fetchJson<{ events: PublicEvent[] }>(`/onchurch/sites/${slug}/events`, { events: [] });
  const upcoming = pickUpcoming(data.events);
  const head = upcoming[0];

  if (!head) {
    return (
      <div className="news-feature">
        <LightRays className="news-feature-bg" style={{ width: "100%", height: "100%", position: "absolute", inset: 0, color: "white" }} />
        <div style={{ position: "relative", zIndex: 1, display: "flex", flexDirection: "column", height: "100%", justifyContent: "space-between" }}>
          <div>
            <div className="news-feature-tag"><span className="pulse" />{pick(lang, { ko: "다가오는 일정", en: "Upcoming" })}</div>
            <h2 className="news-feature-title">{pick(lang, { ko: "예정된 일정이 없습니다", en: "No upcoming events" })}</h2>
            <p className="news-feature-desc">{pick(lang, { ko: `${churchName}의 새로운 일정을 곧 알려드릴게요.`, en: `We'll share new events from ${churchName} soon.` })}</p>
          </div>
          <div>
            <Link href={url("/schedule")} className="news-feature-cta">
              {pick(lang, { ko: "전체 일정 보기", en: "View full calendar" })} <Icon.arrow style={{ width: 14, height: 14 }} />
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const { day, mon } = dateParts(head.startAt, head.startAt);
  const p = seoulParts(head.startAt);
  const dateStr = p ? `${p.year}.${String(p.month).padStart(2, "0")}.${String(p.day).padStart(2, "0")}` : "";
  const timeStr = head.isAllDay
    ? pick(lang, { ko: "종일", en: "All day" })
    : p
      ? `${String(p.hours).padStart(2, "0")}:${String(p.minutes).padStart(2, "0")}`
      : "";

  return (
    <div className="news-feature">
      <LightRays className="news-feature-bg" style={{ width: "100%", height: "100%", position: "absolute", inset: 0, color: "white" }} />
      <div style={{ position: "relative", zIndex: 1, display: "flex", flexDirection: "column", height: "100%", justifyContent: "space-between" }}>
        <div>
          <div className="news-feature-tag"><span className="pulse" />{pick(lang, { ko: "다가오는 일정", en: "Upcoming" })} · {mon} {day}</div>
          <h2 className="news-feature-title">{head.title}</h2>
          <p className="news-feature-meta-line">
            {dateStr} · {timeStr}
            {head.location ? ` · ${head.location}` : ""}
          </p>
          {head.description && (
            <p className="news-feature-desc">{head.description}</p>
          )}
        </div>
        <div>
          <Link href={url(schedulePath("/schedule", head.startAt))} className="news-feature-cta">
            {pick(lang, { ko: "전체 일정 보기", en: "View full calendar" })} <Icon.arrow style={{ width: 14, height: 14 }} />
          </Link>
        </div>
      </div>
    </div>
  );
}

async function UpcomingEventsListSection({ slug, url, lang }: { slug: string; url: (p: string) => string; lang: Lang }) {
  const data = await fetchJson<{ events: PublicEvent[] }>(`/onchurch/sites/${slug}/events`, { events: [] });
  // 왼쪽 hero 카드가 첫 번째(가장 가까운) 일정을 보여주므로, 리스트는 그 이후 5개만.
  const upcoming = pickUpcoming(data.events).slice(1, 6);
  return (
    <ul className="news-list">
      {upcoming.length === 0 ? (
        <li style={{ color: "var(--muted)", fontSize: 13, padding: "24px 0", textAlign: "center" }}>
          {pick(lang, { ko: "이후 예정된 일정이 없습니다.", en: "No more upcoming events." })}
        </li>
      ) : (
        upcoming.map((item) => {
          const { day, mon } = dateParts(item.startAt, item.startAt);
          const p = seoulParts(item.startAt);
          const timeStr = item.isAllDay
            ? pick(lang, { ko: "종일", en: "All day" })
            : p
              ? `${String(p.hours).padStart(2, "0")}:${String(p.minutes).padStart(2, "0")}`
              : "";
          return (
            <li key={item.id} className="news-item">
              <Link href={url(schedulePath("/schedule", item.startAt))} style={{ display: "contents" }}>
                <div className="news-item-date">
                  <span className="day">{day}</span>
                  <span className="mon">{mon}</span>
                </div>
                <div className="news-item-body">
                  <div className="news-item-title">{item.title}</div>
                  <div className="news-item-cat">{timeStr}{item.location ? ` · ${item.location}` : ""}</div>
                </div>
                <div className="news-item-pin"><Icon.arrow style={{ width: 12, height: 12 }} /></div>
              </Link>
            </li>
          );
        })
      )}
    </ul>
  );
}

function FeaturedEventSkeleton() {
  return (
    <div className="news-feature" aria-hidden>
      <div style={{ position: "relative", zIndex: 1, display: "flex", flexDirection: "column", height: "100%", justifyContent: "space-between", gap: 16 }}>
        <span className="skel" style={{ width: 160, height: 18 }} />
        <span className="skel" style={{ width: "80%", height: 36 }} />
        <span className="skel" style={{ width: "60%", height: 16 }} />
      </div>
    </div>
  );
}

function NoticesListSkeleton() {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12, paddingTop: 8 }}>
      <span className="skel" style={{ height: 56 }} />
      <span className="skel" style={{ height: 56 }} />
      <span className="skel" style={{ height: 56 }} />
    </div>
  );
}

// 요일 타임라인: 이름·시간에 적힌 요일로 묶는다(주일 → 월~토 → 매일). 요일이 없는 주중 예배는 주일로 본다.
const DAYS = ["주일", "월요일", "화요일", "수요일", "목요일", "금요일", "토요일"] as const;
const DAYS_EN = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const DAY_RE = [/주일|일요/, /월요/, /화요/, /수요/, /목요/, /금요/, /토요/];

function worshipDay(w: PublicWorshipService): number {
  if (w.tag === "DAILY") return 7;
  const i = DAY_RE.findIndex((re) => re.test(`${w.name} ${w.time}`));
  return i < 0 ? 0 : i;
}

function WorshipTimeline({ services, lang }: { services: PublicWorshipService[]; lang: Lang }) {
  const groups = new Map<number, PublicWorshipService[]>();
  for (const w of services) {
    const d = worshipDay(w);
    groups.set(d, [...(groups.get(d) ?? []), w]);
  }
  const label = (d: number) => (d === 7 ? pick(lang, { ko: "매일", en: "Daily" }) : lang === "en" ? DAYS_EN[d] : DAYS[d]);
  return (
    <div className="worship-tl">
      {[...groups.keys()].sort((a, b) => a - b).map((d) => (
        <div key={d} className="worship-tl-group">
          <div className="worship-tl-day">{label(d)}</div>
          <div>
            {(groups.get(d) ?? []).map((w) => (
              <div key={w.id} className={`worship-tl-row ${w.isFeatured ? "feat" : ""}`}>
                {/* 묶은 요일과 같은 요일 글자는 시간에서 뺀다('수요일 오후 7:30' → '오후 7:30'). */}
                <div className="worship-tl-time">{d > 0 && d < 7 ? w.time.replace(new RegExp(`^${DAYS[d]}\\s*`), "") : w.time}</div>
                <div className="worship-tl-name">
                  {w.name}
                  {w.isFeatured && <span className="worship-tl-pill">{pick(lang, { ko: "대표", en: "Main" })}</span>}
                </div>
                {w.meta && <div className="worship-tl-meta">{w.meta}</div>}
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

async function WorshipScheduleSection({ slug, url, lang, design }: { slug: string; url: (p: string) => string; lang: Lang; design?: SectionDesignId }) {
  const data = await fetchJson<{ services: PublicWorshipService[] }>(`/onchurch/sites/${slug}/worship`, { services: [] });
  const allServices = data.services;
  if (allServices.length === 0) return null;
  const timeline = design === "timeline";
  // 대표 예배를 중심으로 최대 3개만 노출 (대표 앞뒤로 채우되 목록 범위 안에서 클램프).
  // 대표가 없으면 앞에서 3개.
  const featuredIndex = allServices.findIndex((w) => w.isFeatured);
  let start = featuredIndex < 0 ? 0 : featuredIndex - 1;
  start = Math.max(0, Math.min(start, allServices.length - 3));
  const worshipServices = allServices.slice(start, start + 3);
  return (
    <section className="section section-tinted">
      <div className="container">
        <div className="section-head">
          <div>
            <span className="eyebrow">Worship Schedule</span>
            <h2>{pick(lang, { ko: "함께 드리는 예배", en: "Worship together" })}</h2>
          </div>
          <div className="section-head-action">
            <Link href={url("/worship")}>{pick(lang, { ko: "전체 예배 안내", en: "All services" })} <Icon.arrow style={{ width: 12, height: 12 }} /></Link>
          </div>
        </div>
        {timeline ? <WorshipTimeline services={allServices} lang={lang} /> : (
        <div className="worship-grid">
          {worshipServices.map((w) => (
            <div key={w.id} className={`worship-card ${w.isFeatured ? "feat" : ""}`}>
              <span className="worship-cat">{w.tag}</span>
              <div className="worship-name">{w.name}</div>
              <div className="worship-time">{w.time}</div>
              {w.meta && <div className="worship-meta">{w.meta}</div>}
              {w.isFeatured && <span className="worship-pill">{pick(lang, { ko: "대표 예배", en: "Main service" })}</span>}
            </div>
          ))}
        </div>
        )}
      </div>
    </section>
  );
}

function SectionSkeleton({ tinted = false, height = 220 }: { tinted?: boolean; height?: number }) {
  return (
    <section className={`section ${tinted ? "section-tinted" : ""}`}>
      <div className="container">
        <span className="skel" style={{ width: 200, height: 14, marginBottom: 12 }} />
        <span className="skel" style={{ width: 360, height: 32, marginBottom: 24 }} />
        <span className="skel" style={{ width: "100%", height }} />
      </div>
    </section>
  );
}

async function HomeSermonsSection({ slug, url, lang, design }: { slug: string; url: (p: string) => string; lang: Lang; design?: SectionDesignId }) {
  const magazine = design === "magazine";
  const data = await fetchJson<{ series: PublicSermonSeries[]; sermons: PublicSermon[] }>(
    `/onchurch/sites/${slug}/sermons`,
    { series: [], sermons: [] },
  );
  const uncategorized = pick(lang, { ko: "미분류", en: "Uncategorized" });
  const seriesById = new Map(data.series.map((s) => [s.id, s.name] as const));
  // 매거진형: 큰 설교 1 + 지난 설교 4.
  const sermons: Sermon[] = data.sermons.slice(0, magazine ? 5 : 3).map((s, i) => ({
    series: s.seriesId != null ? seriesById.get(s.seriesId) ?? uncategorized : uncategorized,
    title: s.title,
    pastor: s.pastor ?? "",
    date: s.date ?? "",
    duration: s.duration ?? "",
    videoUrl: s.videoUrl,
    grad: GRAD_CYCLE[i % GRAD_CYCLE.length],
  }));
  if (sermons.length === 0) return null;
  return (
    <section className="section">
      <div className="container">
        <div className="section-head">
          <div>
            <span className="eyebrow">Sermons</span>
            <h2>{pick(lang, { ko: "함께 드리는 예배", en: "Worship together" })}</h2>
          </div>
          <div className="section-head-action">
            <Link href={url("/sermons")}>{pick(lang, { ko: "설교 전체 보기", en: "All sermons" })} <Icon.arrow style={{ width: 12, height: 12 }} /></Link>
          </div>
        </div>
        <SermonFeatureGrid
          sermons={sermons}
          layout={magazine ? "magazine" : undefined}
          labels={pick(lang, { ko: { latest: "최신 설교", past: "지난 설교" }, en: { latest: "Latest", past: "Past sermons" } })}
        />
      </div>
    </section>
  );
}

async function PastorSection({ slug, url, lang }: { slug: string; url: (p: string) => string; lang: Lang }) {
  const data = await fetchJson<{ pastor: PublicPastor }>(`/onchurch/sites/${slug}/about`, { pastor: null });
  const pastor = data.pastor;
  if (!pastor || (!pastor.message?.trim() && !pastor.name)) return null;
  return (
    <section className="section">
      <div className="container">
        <div className="pastor-section">
          <div className="pastor-photo">
            {pastor.photoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={pastor.photoUrl} alt={pastor.name} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
            ) : (
              <div className="pastor-photo-label">{pick(lang, { ko: "담임목사", en: "Senior Pastor" })}</div>
            )}
          </div>
          <div className="pastor-block">
            <span className="eyebrow">Greetings from Pastor</span>
            <h2 className="pastor-name">
              {pastor.name}
              {(pastor.role || pastor.eng) && (
                <span> {pastor.role}{pastor.role && pastor.eng ? " / " : ""}{pastor.eng}</span>
              )}
            </h2>
            {pastor.message && (
              <div className="pastor-msg-wrap">
                <p className="pastor-msg pastor-msg-clamp">
                  {pastor.message.split("\n\n").map((para, i) => (
                    <span key={i} className="pastor-para">
                      {para}
                    </span>
                  ))}
                </p>
              </div>
            )}
            <div className="pastor-sign">{pick(lang, { ko: "담임목사", en: "Senior Pastor" })} <strong>{pastor.name.replace(/\s/g, "")}</strong></div>
            <div style={{ marginTop: 28 }}>
              <Link href={url("/about")} className="btn btn-secondary">
                {pick(lang, { ko: "교회 소개 자세히", en: "More about us" })} <Icon.arrow style={{ width: 14, height: 14 }} />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

// ------ 섹션 빌더 ------
// 홈을 구성하는 섹션 노드를 키별로 만든다. 기본 홈(DefaultHome)과,
// 섹션마다 기본/모던을 섞어 그리는 mixed-home 이 함께 쓴다.

export type HomeSectionsInput = {
  church: PublicChurch;
  tenant: string;
  lang: Lang;
  pathPrefix: string;
  initialLive: boolean;
  bannerLayout?: "standard" | "carousel";
  quickLayout?: "standard" | "image-card";
  // 섹션별 디자인(기본 템플릿의 추가 모양: 예배 timeline, 말씀 featured, 소식 card·list, 갤러리 magazine).
  designs?: Partial<Record<HomeSectionKey, SectionDesignId>>;
};

// 교회 소식(기본 디자인): 공지 카테고리별 최신 글을 카드로 묶어 보여준다. 카테고리 규칙은 모던 섹션과 같다.
function noticeDate(n: PublicNotice): string {
  const p = seoulParts(n.publishedAt ?? n.createdAt);
  return p ? `${p.year}.${String(p.month).padStart(2, "0")}.${String(p.day).padStart(2, "0")}` : "";
}

// 교회 소식 카드형·목록형: 최신 글(고정글 먼저) 6개. 카드형은 고정글을 진한 카드로, 모바일은 4개까지만(CSS).
function HomeNewsAlt({ notices, url, lang, design }: { notices: PublicNotice[]; url: (p: string) => string; lang: Lang; design: "card" | "list" }) {
  const items = [...notices.filter((n) => n.isPinned), ...notices.filter((n) => !n.isPinned)].slice(0, 6);
  const general = pick(lang, { ko: "일반", en: "General" });
  const noticeLabel = pick(lang, { ko: "공지", en: "Notice" });
  if (design === "list") {
    return (
      <div className="home-news-lines">
        {items.map((n) => (
          <Link key={n.id} href={url("/notices")} className="home-news-line">
            <span className="home-news-line-title">
              {n.isPinned && <span className="home-news-line-pin">{noticeLabel}</span>}
              {n.title}
            </span>
            <span className="home-news-line-date">{noticeDate(n)}</span>
            <span className="home-news-line-meta">{n.category?.trim() || general}{n.author ? ` · ${n.author}` : ""}</span>
          </Link>
        ))}
      </div>
    );
  }
  return (
    <div className="home-news-cards">
      {items.map((n) => (
        <Link key={n.id} href={url("/notices")} className={`home-news-cardx ${n.isPinned ? "pinned" : ""}`}>
          <span className="home-news-cardx-cat">{n.isPinned ? `📌 ${n.category?.trim() || noticeLabel}` : n.category?.trim() || general}</span>
          <span className="home-news-cardx-title">{n.title}</span>
          {n.content && <span className="home-news-cardx-text">{n.content}</span>}
          <span className="home-news-cardx-meta">{n.author ? `${n.author} · ` : ""}{noticeDate(n)}</span>
        </Link>
      ))}
    </div>
  );
}

async function HomeNewsSection({ slug, url, lang, design }: { slug: string; url: (p: string) => string; lang: Lang; design?: SectionDesignId }) {
  const [data, catData] = await Promise.all([
    fetchJson<{ notices: PublicNotice[] }>(`/onchurch/sites/${slug}/notices?page=1&size=40`, { notices: [] }),
    fetchJson<{ categories: PublicNoticeCategory[] }>(`/onchurch/sites/${slug}/notice-categories`, { categories: [] }),
  ]);
  if (data.notices.length === 0) return null;
  const configured = catData.categories.filter((c) => c.isActive);
  const cards: [string, PublicNotice[]][] = configured.length
    ? configured
        .map((c): [string, PublicNotice[]] => [c.name, c.isAll ? data.notices : data.notices.filter((n) => n.category?.trim() === c.name)])
        .filter(([, items]) => items.length > 0)
        .slice(0, 3)
    : [[pick(lang, { ko: "교회 소식", en: "Church News" }), data.notices]];
  if (cards.length === 0) return null;
  return (
    <section className="section section-tinted">
      <div className="container">
        <div className="section-head">
          <div>
            <span className="eyebrow">News</span>
            <h2>{pick(lang, { ko: "교회 소식", en: "Church News" })}</h2>
          </div>
          <div className="section-head-action">
            <Link href={url("/notices")}>{pick(lang, { ko: "소식 전체 보기", en: "All news" })} <Icon.arrow style={{ width: 12, height: 12 }} /></Link>
          </div>
        </div>
        {design === "card" || design === "list" ? <HomeNewsAlt notices={data.notices} url={url} lang={lang} design={design} /> : (
        <div className="home-news-grid" style={{ "--news-cols": cards.length } as CSSProperties}>
          {cards.map(([cat, items]) => (
            <div key={cat} className="news-list-card home-news-card">
              <div className="news-list-head">
                <h3>{cat}</h3>
                <Link href={url("/notices")}>{pick(lang, { ko: "전체보기", en: "See all" })} →</Link>
              </div>
              <ul className="news-list">
                {items.slice(0, 4).map((n) => {
                  const { day, mon } = dateParts(n.publishedAt, n.createdAt);
                  return (
                    <li key={n.id} className="news-item">
                      <Link href={url("/notices")} style={{ display: "contents" }}>
                        <div className="news-item-date">
                          <span className="day">{day}</span>
                          <span className="mon">{mon}</span>
                        </div>
                        <div className="news-item-body">
                          <div className="news-item-title">{n.title}</div>
                          {n.category?.trim() && <div className="news-item-cat">{n.category.trim()}</div>}
                        </div>
                        <div className="news-item-pin"><Icon.arrow style={{ width: 12, height: 12 }} /></div>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
        )}
      </div>
    </section>
  );
}

// 갤러리(기본 디자인): 최근 앨범 3개를 둥근 카드로 보여준다.
// 매거진형: 큰 앨범 하나 + 작은 앨범 넷, 제목은 사진 위에 늘 보인다.
async function HomeGallerySection({ slug, url, lang, design }: { slug: string; url: (p: string) => string; lang: Lang; design?: SectionDesignId }) {
  const data = await fetchJson<{ groups: GalleryGroup[] }>(`/onchurch/sites/${slug}/galleries?page=1&size=8`, { groups: [] });
  const magazine = design === "magazine";
  const tiles = data.groups.slice(0, magazine ? 5 : 3);
  if (tiles.length === 0) return null;
  return (
    <section className="section">
      <div className="container">
        <div className="section-head">
          <div>
            <span className="eyebrow">Gallery</span>
            <h2>{pick(lang, { ko: "갤러리", en: "Gallery" })}</h2>
          </div>
          <div className="section-head-action">
            <Link href={url("/gallery")}>{pick(lang, { ko: "갤러리 전체 보기", en: "View gallery" })} <Icon.arrow style={{ width: 12, height: 12 }} /></Link>
          </div>
        </div>
        {magazine ? (
          <div className="home-gallery-mag">
            {tiles.map((g, i) => (
              <Link
                key={g.groupKey}
                href={url("/gallery")}
                className={`home-gallery-mag-item ${g.coverUrl ? "" : GRAD_CYCLE[i % GRAD_CYCLE.length]}`}
                style={g.coverUrl ? { backgroundImage: `url("${g.coverUrl}")` } : undefined}
              >
                <span className="home-gallery-mag-title">{g.title}</span>
                {g.count > 0 && <span className="home-gallery-mag-count">{pick(lang, { ko: `사진 ${g.count}장`, en: `${g.count} photos` })}</span>}
              </Link>
            ))}
          </div>
        ) : (
        <div className="home-gallery-grid">
          {tiles.map((g, i) => (
            <Link key={g.groupKey} href={url("/gallery")} className="home-gallery-card">
              <div
                className={`home-gallery-media ${g.coverUrl ? "" : GRAD_CYCLE[i % GRAD_CYCLE.length]}`}
                style={g.coverUrl ? { backgroundImage: `url("${g.coverUrl}")` } : undefined}
              />
              <div className="home-gallery-body">
                <div className="home-gallery-title">{g.title}</div>
                {g.count > 0 && <div className="home-gallery-count">{pick(lang, { ko: `사진 ${g.count}장`, en: `${g.count} photos` })}</div>}
              </div>
            </Link>
          ))}
        </div>
        )}
      </div>
    </section>
  );
}

// 찾아오시는 길 · 지도 + 정보 카드: 구글 지도를 섹션에 크게 깔고 주소·대표 예배·전화 카드를 올린다.
// 버튼은 네이버 지도·카카오맵 앱(웹)으로 주소 검색을 연다. 주소가 없으면 지도 없이 카드만.
async function VisitMapCardSection({ church, slug, url, lang, worshipEnabled }: { church: PublicChurch; slug: string; url: (p: string) => string; lang: Lang; worshipEnabled: boolean }) {
  const address = church.address?.trim() || null;
  const phone = church.phone?.trim() || null;
  const data = worshipEnabled ? await fetchJson<{ services: PublicWorshipService[] }>(`/onchurch/sites/${slug}/worship`, { services: [] }) : { services: [] };
  const main = data.services.find((w) => w.isFeatured) ?? data.services[0] ?? null;
  const q = address ? encodeURIComponent(address) : "";
  return (
    <section className="section">
      <div className="container">
        <div className="section-head">
          <div>
            <span className="eyebrow">Visit</span>
            <h2>{pick(lang, { ko: "찾아오시는 길", en: "Directions" })}</h2>
          </div>
        </div>
        <div className={`visit-mapcard ${address ? "" : "no-map"}`}>
          {address && (
            <div className="visit-mapcard-map">
              <GoogleMap address={address} name={church.name} />
            </div>
          )}
          <div className="visit-mapcard-card">
            <span className="visit-mapcard-eyebrow">{pick(lang, { ko: "처음 오시는 분을 환영합니다", en: "Welcome, first-time visitors" })}</span>
            <h3 className="visit-mapcard-name">{church.name}</h3>
            <dl className="visit-mapcard-info">
              {address && (<><dt>{pick(lang, { ko: "주소", en: "Address" })}</dt><dd>{address}</dd></>)}
              {main && (<><dt>{pick(lang, { ko: "예배", en: "Worship" })}</dt><dd>{main.name} {main.time}</dd></>)}
              {phone && (<><dt>{pick(lang, { ko: "전화", en: "Phone" })}</dt><dd><a href={`tel:${phone.replace(/[^0-9+]/g, "")}`}>{phone}</a></dd></>)}
            </dl>
            <div className="visit-mapcard-actions">
              {address ? (
                <>
                  <a className="visit-mapcard-btn primary" href={`https://map.naver.com/p/search/${q}`} target="_blank" rel="noopener noreferrer">{pick(lang, { ko: "네이버 지도", en: "Naver Map" })}</a>
                  <a className="visit-mapcard-btn" href={`https://map.kakao.com/link/search/${q}`} target="_blank" rel="noopener noreferrer">{pick(lang, { ko: "카카오맵", en: "Kakao Map" })}</a>
                  <CopyAddressButton address={address} label={pick(lang, { ko: "주소 복사", en: "Copy address" })} done={pick(lang, { ko: "복사됨", en: "Copied" })} />
                </>
              ) : (
                <Link className="visit-mapcard-btn primary" href={url("/directions")}>{pick(lang, { ko: "찾아오시는 길", en: "Directions" })}</Link>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export function buildDefaultHomeSections({ church, tenant, lang, pathPrefix, bannerLayout, quickLayout, designs = {} }: HomeSectionsInput): Partial<Record<HomeSectionKey, ReactNode>> {
  const url = (path: string) => `${pathPrefix}${path}`;
  const slug = encodeURIComponent(tenant);
  const enabled = church.enabledPages ?? [];
  const isPageEnabled = (id: string) => (id === "directions" ? !enabled.includes("hide:directions") : enabled.length === 0 || enabled.includes(id));
  const showHomeEvents = isPageEnabled("schedule");
  const youtubeUrl = church.youtubeUrl?.trim() || null;
  const instagramUrl = church.instagramUrl?.trim() || null;

  // 관리자가 고른 홈 바로가기 항목(순서 포함). 비어 있으면 기본 항목. 각 항목은 사용 가능 여부로 한 번 더 필터.
  const quickKeys = (church.homeQuickLinks?.length ? church.homeQuickLinks : DEFAULT_QUICK_LINK_KEYS).slice(0, 4);
  type QuickItem = { def: (typeof QUICK_LINK_DEFS)[number]; href: string; external: boolean; labels: { title: string; desc: string } | null };
  const quickItems = quickKeys
    .map((k) => QUICK_LINK_DEFS.find((d) => d.key === k))
    .filter((d): d is (typeof QUICK_LINK_DEFS)[number] => !!d)
    .map((d): QuickItem | null => {
      if (d.kind === "custom") {
        const custom = church.homeCustomLink;
        return isCustomLinkReady(custom)
          ? { def: d, href: normalizeCustomLinkUrl(custom.url), external: true, labels: { title: custom.title, desc: custom.desc } }
          : null;
      }
      if (d.kind === "external") {
        const href = d.external === "youtube" ? youtubeUrl : instagramUrl;
        return href ? { def: d, href, external: true, labels: null } : null;
      }
      return d.pageId && isPageEnabled(d.pageId)
        ? { def: d, href: url(`/${d.pageId}`), external: false, labels: null }
        : null;
    })
    .filter((x): x is QuickItem => !!x);

  const sections: Partial<Record<HomeSectionKey, ReactNode>> = {
    banner: (
      <Suspense fallback={null}>
        <TopBannerSection slug={slug} layout={bannerLayout} />
      </Suspense>
    ),
    events: showHomeEvents ? (
      <section className="hero">
        <div className="hero-bg">
          <Mesh style={{ width: "100%", height: "100%", position: "absolute", inset: 0 }} />
        </div>
        <div className="hero-inner">
          <Suspense fallback={<FeaturedEventSkeleton />}>
            <HeroFeaturedEventSection slug={slug} url={url} churchName={church.name} lang={lang} />
          </Suspense>

          <div className="news-list-card">
            <div className="news-list-head">
              <h3>{pick(lang, { ko: "다가오는 일정", en: "Upcoming" })}</h3>
              <Link href={url("/schedule")}>{pick(lang, { ko: "전체보기", en: "See all" })} →</Link>
            </div>
            <Suspense fallback={<NoticesListSkeleton />}>
              <UpcomingEventsListSection slug={slug} url={url} lang={lang} />
            </Suspense>
          </div>
        </div>
      </section>
    ) : null,
    quick: quickItems.length > 0 ? (
      <section className="hero hero-quick-only">
        <div className="container">
          <div className="quick-strip" style={{ "--quick-count": Math.min(quickItems.length, 4) } as CSSProperties}>
            {quickItems.map(({ def, href, external, labels: customLabels }) => {
              const QuickIcon = Icon[def.ic];
              const labels = customLabels ?? quickLinkLabels(def, lang);
              const cardClass = quickLayout === "image-card" ? "quick-card quick-card-with-image" : "quick-card";
              const details = (
                <>
                  <div className="quick-card-title">{labels.title}</div>
                  <div className="quick-card-desc">{labels.desc}</div>
                  <div className="quick-card-arrow">{pick(lang, { ko: "바로가기", en: "See more" })} <Icon.arrow style={{ width: 12, height: 12 }} /></div>
                </>
              );
              const inner = quickLayout === "image-card" ? (
                <>
                  <Image className="quick-card-image" src={quickLinkImageSrc(def.key)} width={414} height={304} alt="" unoptimized />
                  <div className="quick-card-body">{details}</div>
                </>
              ) : (
                <>
                  <div className="quick-card-icon"><QuickIcon width={22} height={22} /></div>
                  {details}
                </>
              );
              return external ? (
                <a key={def.key} href={href} target="_blank" rel="noopener noreferrer" className={cardClass}>{inner}</a>
              ) : (
                <Link key={def.key} href={href} className={cardClass}>{inner}</Link>
              );
            })}
          </div>
        </div>
      </section>
    ) : null,
    worship: isPageEnabled("worship") ? (
      <Suspense fallback={<SectionSkeleton tinted height={200} />}>
        <WorshipScheduleSection slug={slug} url={url} lang={lang} design={designs.worship} />
      </Suspense>
    ) : null,
    sermons: isPageEnabled("sermons") ? (
      <Suspense fallback={<SectionSkeleton height={320} />}>
        <HomeSermonsSection slug={slug} url={url} lang={lang} design={designs.sermons} />
      </Suspense>
    ) : null,
    visit: designs.visit === "map-card" ? (
      <Suspense fallback={<SectionSkeleton height={360} />}>
        <VisitMapCardSection church={church} slug={slug} url={url} lang={lang} worshipEnabled={isPageEnabled("worship")} />
      </Suspense>
    ) : (
      <section className="section section-tinted section-compact">
        <div className="container">
          <div className="pray-cta">
            <Rings className="pray-cta-bg" style={{ color: "var(--primary)" }} />
            <div style={{ position: "relative", zIndex: 1 }}>
              <span className="eyebrow">Visit</span>
              <h3>{pick(lang, { ko: "처음 오시는 분들을 환영합니다", en: "Welcome, first-time visitors" })}</h3>
              <p>{pick(lang, { ko: "예배 시간과 오시는 길을 확인하시고, 언제든 편하게 방문해주세요.", en: "Check our service times and directions, and feel free to visit anytime." })}</p>
            </div>
            <div style={{ position: "relative", zIndex: 1 }}>
              <Link href={url("/directions")} className="btn btn-primary btn-lg">
                <Icon.mapPin style={{ width: 16, height: 16 }} />
                {pick(lang, { ko: "찾아오시는 길", en: "Directions" })}
              </Link>
            </div>
          </div>
        </div>
      </section>
    ),
    pastor: (
      <Suspense fallback={<SectionSkeleton height={280} />}>
        <PastorSection slug={slug} url={url} lang={lang} />
      </Suspense>
    ),
    // 소식·갤러리의 기본 디자인. 관리자 '메뉴 · 홈 구성'이 두 섹션을 모든 교회에 보여주므로 기본 템플릿 홈에도 그린다.
    news: isPageEnabled("notices") ? (
      <Suspense fallback={<SectionSkeleton tinted height={260} />}>
        <HomeNewsSection slug={slug} url={url} lang={lang} design={designs.news} />
      </Suspense>
    ) : null,
    gallery: isPageEnabled("gallery") ? (
      <Suspense fallback={<SectionSkeleton height={260} />}>
        <HomeGallerySection slug={slug} url={url} lang={lang} design={designs.gallery} />
      </Suspense>
    ) : null,
  };


  return sections;
}

// 기본(default) 템플릿 홈 — site_template 이 기본이고 디자인 설정이 없는 교회의 홈.
export async function DefaultHome({ church, tenant, lang, pathPrefix }: { church: PublicChurch; tenant: string; lang: Lang; pathPrefix: string }) {
  const url = (path: string) => `${pathPrefix}${path}`;
  const enabled = church.enabledPages ?? [];
  const isPageEnabled = (id: string) => (id === "directions" ? !enabled.includes("hide:directions") : enabled.length === 0 || enabled.includes(id));
  const sermonsEnabled = isPageEnabled("sermons");
  const initialLive = sermonsEnabled ? (await fetchLiveStatus(tenant)).isLive : false;
  // 관리자 '메뉴 · 홈 구성'과 같은 목록(소식·갤러리 포함)으로 그린다 — 메뉴를 켰는데 홈에 안 나오는 일이 없도록.
  const sectionOrder = normalizeHomeSectionOrder(church.homeSectionOrder, "modern");
  const sections = buildDefaultHomeSections({ church, tenant, lang, pathPrefix, initialLive });

  return (
    <div>
      {sermonsEnabled && <LiveBadge slug={tenant} sermonsHref={url("/sermons")} initialLive={initialLive} />}
      {(() => {
        // 실제로 렌더되는 첫 번째 섹션은 리빌 애니메이션 없이 바로 노출하고,
        // 두 번째 섹션부터 애니메이션을 적용한다.
        const shown = sectionOrder.filter((key) => !isHomeSectionHidden(enabled, key));
        const firstRenderedKey = shown.find((key) => sections[key]);
        return shown.map((key) => {
          const node = sections[key];
          if (!node) return null;
          if (key === firstRenderedKey) return <div key={key}>{node}</div>;
          return <Reveal key={key}>{node}</Reveal>;
        });
      })()}
    </div>
  );
}
