import { Suspense } from "react";
import { cookies } from "next/headers";
import type { Metadata } from "next";
import { pageDesignOf } from "@/lib/page-design";
import { PageHeader } from "@/components/shell/page-header";
import { GalleryView } from "./view";
import { fetchPublicChurch } from "@/lib/public-site";
import { fetchPublicPastor, buildChurchMetadata } from "@/lib/seo";
import { type Lang, pick, normalizeLang } from "@/lib/i18n";

export async function generateMetadata({ params }: { params: Promise<{ tenant: string }> }): Promise<Metadata> {
  const { tenant } = await params;
  const church = await fetchPublicChurch(tenant);
  const lang = normalizeLang(church?.siteLang);
  if (!church) return { title: pick(lang, { ko: "갤러리", en: "Gallery" }), robots: { index: false, follow: false } };
  const pastor = await fetchPublicPastor(tenant);
  return buildChurchMetadata(church, pastor, {
    pageTitle: pick(lang, { ko: "갤러리", en: "Gallery" }),
    path: "/gallery",
    pageDescription: pick(lang, {
      ko: `${church.name}의 공동체 사진과 행사 기록을 갤러리로 만나보세요.`,
      en: `Explore ${church.name}'s community photos and event highlights in the gallery.`,
    }),
    extraKeywords: pick(lang, {
      ko: ["갤러리", "교회 사진", "행사 사진", "공동체"],
      en: ["gallery", "church photos", "event photos", "community"],
    }),
  });
}

const LAYOUT = [
  { col: 6, row: 2 }, { col: 3, row: 2 }, { col: 3, row: 1 },
  { col: 3, row: 1 }, { col: 4, row: 2 }, { col: 4, row: 1 },
  { col: 4, row: 1 }, { col: 4, row: 1 }, { col: 4, row: 1 },
];

type ApiCategory = { id: number; name: string; isActive: boolean; isAll: boolean };
type ApiGroupPhoto = { id: number; photoUrl: string | null; grad: string | null; title: string; date: string | null };
type ApiGroup = {
  groupKey: string;
  categoryId: number | null;
  title: string;
  date: string | null;
  coverUrl: string | null;
  grad: string | null;
  count: number;
  photos: ApiGroupPhoto[];
};

// 매거진형: 큰 앨범 하나(6칸·2줄) + 작은 앨범 넷(3칸씩)이 한 묶음으로 반복된다.
const MAGAZINE_LAYOUT = [
  { col: 6, row: 2 }, { col: 3, row: 1 }, { col: 3, row: 1 }, { col: 3, row: 1 }, { col: 3, row: 1 },
];

const PAGE_SIZE = 12;

async function fetchGalleryFirstPage(
  slug: string,
): Promise<{ categories: ApiCategory[]; groups: ApiGroup[]; totalCount: number }> {
  const base = process.env.NEXT_PUBLIC_API_URL ?? "https://api-artinfokorea.com";
  try {
    // 로그인한 교인이면 토큰을 함께 보내 회원공개 사진까지 받는다 (비로그인은 전체공개만).
    const token = (await cookies()).get("onchurch.accessToken")?.value;
    const res = await fetch(`${base}/onchurch/sites/${encodeURIComponent(slug)}/galleries?page=1&size=${PAGE_SIZE}`, {
      cache: "no-store",
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    });
    if (!res.ok) return { categories: [], groups: [], totalCount: 0 };
    const body = await res.json();
    return {
      categories: (body?.item?.categories ?? []) as ApiCategory[],
      groups: (body?.item?.groups ?? []) as ApiGroup[],
      totalCount: (body?.item?.totalCount ?? 0) as number,
    };
  } catch {
    return { categories: [], groups: [], totalCount: 0 };
  }
}

async function GalleryContent({ tenant, lang, design }: { tenant: string; lang: Lang; design: string }) {
  const data = await fetchGalleryFirstPage(tenant);
  return (
    <GalleryView
      slug={tenant}
      categories={data.categories}
      initialGroups={data.groups}
      totalCount={data.totalCount}
      pageSize={PAGE_SIZE}
      layout={design === "magazine" ? MAGAZINE_LAYOUT : LAYOUT}
      variant={design === "magazine" ? "magazine" : undefined}
      lang={lang}
    />
  );
}

function GallerySkeleton() {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(12, 1fr)", gap: 12 }}>
      <span className="skel" style={{ gridColumn: "span 6", height: 320 }} />
      <span className="skel" style={{ gridColumn: "span 3", height: 320 }} />
      <span className="skel" style={{ gridColumn: "span 3", height: 150 }} />
      <span className="skel" style={{ gridColumn: "span 3", height: 150 }} />
      <span className="skel" style={{ gridColumn: "span 4", height: 320 }} />
      <span className="skel" style={{ gridColumn: "span 4", height: 150 }} />
      <span className="skel" style={{ gridColumn: "span 4", height: 150 }} />
    </div>
  );
}

export default async function GalleryPage({ params, searchParams }: { params: Promise<{ tenant: string }>; searchParams: Promise<{ design?: string | string[] }> }) {
  const { tenant } = await params;
  const church = await fetchPublicChurch(tenant);
  const design = pageDesignOf(church, (await searchParams).design, "gallery");
  const lang = normalizeLang(church?.siteLang);
  return (
    <div>
      <PageHeader
        eyebrow="GALLERY"
        title={pick(lang, { ko: "갤러리", en: "Gallery" })}
        sub={pick(lang, {
          ko: "우리 공동체의 사진과 추억을 모아 두는 곳입니다.",
          en: "A place to gather our community's photos and memories.",
        })}
      />
      <section className="section">
        <div className="container">
          <Suspense fallback={<GallerySkeleton />}>
            <GalleryContent tenant={tenant} lang={lang} design={design} />
          </Suspense>
        </div>
      </section>
    </div>
  );
}
