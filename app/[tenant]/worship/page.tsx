import { Suspense } from "react";
import type { Metadata } from "next";
import { PageHeader } from "@/components/shell/page-header";
import { fetchPublicChurch } from "@/lib/public-site";
import { fetchPublicPastor, buildChurchMetadata } from "@/lib/seo";
import { type Lang, normalizeLang, pick } from "@/lib/i18n";
import { pageDesignOf } from "@/lib/page-design";

export async function generateMetadata({ params }: { params: Promise<{ tenant: string }> }): Promise<Metadata> {
  const { tenant } = await params;
  const church = await fetchPublicChurch(tenant);
  if (!church) return { title: "예배 안내", robots: { index: false, follow: false } };
  const lang = normalizeLang(church.siteLang);
  const pastor = await fetchPublicPastor(tenant);
  return buildChurchMetadata(church, pastor, {
    pageTitle: pick(lang, { ko: "예배 안내", en: "Worship" }),
    path: "/worship",
    pageDescription: pick(lang, {
      ko: `${church.name}의 주일·주중·새벽 예배 시간을 안내합니다.${church.address ? ` 위치: ${church.address}.` : ""}`,
      en: `Service times for Sunday, weekday, and dawn worship at ${church.name}.${church.address ? ` Location: ${church.address}.` : ""}`,
    }),
    extraKeywords: pick(lang, {
      ko: ["예배 안내", "주일예배", "수요예배", "새벽기도", "예배 시간"],
      en: ["Worship", "Sunday Service", "Wednesday Service", "Dawn Prayer", "service times"],
    }),
  });
}

type WorshipServiceTag = "WEEK" | "DAILY";

type WorshipServiceItem = {
  id: number;
  tag: WorshipServiceTag;
  name: string;
  time: string;
  meta: string | null;
  isFeatured: boolean;
};

type WorshipData = {
  services: WorshipServiceItem[];
};

async function fetchWorship(slug: string): Promise<WorshipData> {
  const base = process.env.NEXT_PUBLIC_API_URL ?? "https://api-artinfokorea.com";
  try {
    const res = await fetch(`${base}/onchurch/sites/${encodeURIComponent(slug)}/worship`, {
      cache: "no-store",
    });
    if (!res.ok) return { services: [] };
    const body = await res.json();
    return {
      services: (body?.item?.services ?? []) as WorshipServiceItem[],
    };
  } catch {
    return { services: [] };
  }
}

async function WorshipContent({ tenant, lang, design }: { tenant: string; lang: Lang; design: string }) {
  const data = await fetchWorship(tenant);
  const services = data.services;
  if (design === "timeline" && services.length > 0) return <WorshipTimeline services={services} lang={lang} />;
  const weekServices = services.filter((s) => s.tag === "WEEK");
  const dailyServices = services.filter((s) => s.tag === "DAILY");

  return (
    <>
      {weekServices.length > 0 && (
        <WorshipTable heading={pick(lang, { ko: "주일·주중 예배", en: "Weekly Services" })} services={weekServices} lang={lang} />
      )}
      {dailyServices.length > 0 && (
        <WorshipTable heading={pick(lang, { ko: "매일 예배", en: "Daily Services" })} services={dailyServices} lang={lang} style={{ marginTop: weekServices.length > 0 ? 40 : 0 }} />
      )}
      {services.length === 0 && (
        <p style={{ color: "var(--muted)", textAlign: "center", padding: "40px 0" }}>
          {pick(lang, { ko: "등록된 예배가 없습니다.", en: "No services yet." })}
        </p>
      )}
    </>
  );
}

function WorshipTable({ heading, services, lang, style }: { heading: string; services: WorshipServiceItem[]; lang: Lang; style?: React.CSSProperties }) {
  return (
    <div style={style}>
      <h2 className="worship-table-heading">{heading}</h2>
      <div className="worship-table" role="table">
        <div className="worship-table-head" role="row">
          <div role="columnheader">{pick(lang, { ko: "예배", en: "Service" })}</div>
          <div role="columnheader">{pick(lang, { ko: "시간", en: "Time" })}</div>
          <div role="columnheader">{pick(lang, { ko: "안내", en: "Info" })}</div>
        </div>
        {services.map((w) => (
          <div key={w.id} className={`worship-table-row ${w.isFeatured ? "feat" : ""}`} role="row">
            <div className="worship-table-cell name" role="cell">
              <div className="worship-table-name">{w.name}</div>
              {w.isFeatured && <span className="worship-pill">{pick(lang, { ko: "대표", en: "Main" })}</span>}
            </div>
            <div className="worship-table-cell time" role="cell">{w.time}</div>
            <div className="worship-table-cell meta" role="cell">{w.meta || "—"}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

// 요일 타임라인: 이름·시간에 적힌 요일로 묶는다(주일 → 월~토 → 매일). 요일이 없는 주중 예배는 주일로 본다.
const DAYS = ["주일", "월요일", "화요일", "수요일", "목요일", "금요일", "토요일"] as const;
const DAYS_EN = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const DAY_RE = [/주일|일요/, /월요/, /화요/, /수요/, /목요/, /금요/, /토요/];

function dayOf(w: WorshipServiceItem): number {
  if (w.tag === "DAILY") return 7;
  const text = `${w.name} ${w.time}`;
  const i = DAY_RE.findIndex((re) => re.test(text));
  return i < 0 ? 0 : i;
}

function WorshipTimeline({ services, lang }: { services: WorshipServiceItem[]; lang: Lang }) {
  const groups = new Map<number, WorshipServiceItem[]>();
  for (const w of services) {
    const d = dayOf(w);
    groups.set(d, [...(groups.get(d) ?? []), w]);
  }
  const label = (d: number) => (d === 7 ? pick(lang, { ko: "매일", en: "Daily" }) : lang === "en" ? DAYS_EN[d] : DAYS[d]);
  return (
    <div className="worship-tl">
      {[...groups.keys()].sort((a, b) => a - b).map((d) => (
        <div key={d} className="worship-tl-group">
          <h2 className="worship-tl-day">{label(d)}</h2>
          <div className="worship-tl-rows">
            {groups.get(d)!.map((w) => (
              <div key={w.id} className={`worship-tl-row ${w.isFeatured ? "feat" : ""}`}>
                {/* 묶은 요일과 같은 요일 글자는 시간에서 뺀다(수요일 묶음의 '수요일 오후 7:30' → '오후 7:30'). */}
                <div className="worship-tl-time">{d > 0 && d < 7 ? w.time.replace(new RegExp(`^${DAYS[d]}\\s*`), "") : w.time}</div>
                <div className="worship-tl-name">
                  {w.name}
                  {w.isFeatured && <span className="worship-pill">{pick(lang, { ko: "대표", en: "Main" })}</span>}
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

function WorshipSkeleton() {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <span className="skel" style={{ width: 200, height: 28 }} />
      <span className="skel" style={{ width: "100%", height: 56 }} />
      <span className="skel" style={{ width: "100%", height: 56 }} />
      <span className="skel" style={{ width: "100%", height: 56 }} />
      <span className="skel" style={{ width: 200, height: 28, marginTop: 24 }} />
      <span className="skel" style={{ width: "100%", height: 56 }} />
      <span className="skel" style={{ width: "100%", height: 56 }} />
    </div>
  );
}

export default async function WorshipPage({ params, searchParams }: { params: Promise<{ tenant: string }>; searchParams: Promise<{ design?: string | string[] }> }) {
  const { tenant } = await params;
  const church = await fetchPublicChurch(tenant);
  const design = pageDesignOf(church, (await searchParams).design, "worship");
  const lang = normalizeLang(church?.siteLang);
  return (
    <div>
      <PageHeader
        eyebrow="WORSHIP"
        title={pick(lang, { ko: "예배 안내", en: "Worship" })}
        sub={pick(lang, {
          ko: "우리는 매주, 매일 모여 살아계신 하나님을 예배합니다. 어떤 예배든 함께하실 수 있습니다.",
          en: "We gather every week and every day to worship the living God. You are welcome at any service.",
        })}
      />
      <section className="section">
        <div className="container">
          <Suspense fallback={<WorshipSkeleton />}>
            <WorshipContent tenant={tenant} lang={lang} design={design} />
          </Suspense>
        </div>
      </section>
    </div>
  );
}
