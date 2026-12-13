import type { MetadataRoute } from "next";
import { fetchPublicChurch, fetchPublicChurchList } from "@/lib/public-site";
import { getSiteOrigin, getTenantPathPrefix, resolveHost } from "@/lib/seo";
import { PATH_MODE_ORIGIN, isPathMode, isSearchExcluded } from "@/lib/host";

type PageSpec = {
  id: string;
  path: string;
  priority: number;
  changeFrequency: NonNullable<MetadataRoute.Sitemap[number]["changeFrequency"]>;
};

const TENANT_PAGES: PageSpec[] = [
  { id: "about",       path: "/about",       priority: 0.8, changeFrequency: "monthly" },
  { id: "worship",     path: "/worship",     priority: 0.9, changeFrequency: "monthly" },
  { id: "sermons",     path: "/sermons",     priority: 0.8, changeFrequency: "weekly" },
  { id: "notices",     path: "/notices",     priority: 0.7, changeFrequency: "weekly" },
  { id: "schedule",    path: "/schedule",    priority: 0.6, changeFrequency: "weekly" },
  { id: "gallery",     path: "/gallery",     priority: 0.6, changeFrequency: "monthly" },
  { id: "directions",  path: "/directions",  priority: 0.7, changeFrequency: "yearly" },
  { id: "bible",       path: "/bible",       priority: 0.4, changeFrequency: "monthly" },
  { id: "departments", path: "/departments", priority: 0.5, changeFrequency: "monthly" },
];

// 교회 홈 + 켜진 메뉴 페이지 목록. base 는 "https://lusc.everychurch.co.kr" 또는 "https://everychurch.co.kr/lusc".
function churchPageEntries(base: string, enabledPages: string[] | null | undefined, now: Date): MetadataRoute.Sitemap {
  const enabled = new Set(enabledPages ?? []);
  const isEnabled = (id: string) => enabled.size === 0 || enabled.has(id);
  const entries: MetadataRoute.Sitemap = [
    // 경로 방식 홈은 끝 '/' 없이 — "/lusc/" 는 "/lusc" 로 308 넘어가고 canonical 과도 달라 수집에서 빠질 수 있다.
    { url: new URL(base).pathname.length > 1 ? base : `${base}/`, lastModified: now, changeFrequency: "weekly", priority: 1.0 },
  ];
  for (const page of TENANT_PAGES) {
    if (!isEnabled(page.id)) continue;
    entries.push({
      url: `${base}${page.path}`,
      lastModified: now,
      changeFrequency: page.changeFrequency,
      priority: page.priority,
    });
  }
  return entries;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const resolved = await resolveHost();
  const origin = await getSiteOrigin();
  const now = new Date();

  // 서비스 랜딩 도메인: 랜딩 + 공개된 모든 교회 홈페이지를 한곳에서 색인 유도
  // (구글 서치콘솔 "도메인 속성" 인증 시 크로스-서브도메인 URL 정상 수집됨)
  if (resolved.kind === "root") {
    const entries: MetadataRoute.Sitemap = [
      { url: `${origin}/`, lastModified: now, changeFrequency: "weekly", priority: 1.0 },
    ];
    const churches = await fetchPublicChurchList();
    for (const c of churches) {
      if (isSearchExcluded(c.slug)) continue;
      // 경로 방식 교회는 루트 도메인 아래 페이지들을 직접 싣는다(같은 호스트라 네이버가 수집한다).
      if (!c.customDomain && isPathMode(c.slug) && origin === PATH_MODE_ORIGIN) {
        const church = await fetchPublicChurch(c.slug);
        if (church) entries.push(...churchPageEntries(`${origin}/${c.slug}`, church.enabledPages, now));
        continue;
      }
      // 자체 도메인이 연결된 교회는 서브도메인이 아니라 대표 주소를 싣는다(서브도메인은 canonical 로 대표 주소를 가리킨다).
      const churchUrl = c.customDomain
        ? `https://${c.customDomain}/`
        : `${origin.replace("://", `://${c.slug}.`)}/`;
      entries.push({
        url: churchUrl,
        lastModified: now,
        changeFrequency: "weekly",
        priority: 0.8,
      });
    }
    return entries;
  }

  // 알 수 없는 호스트: 빈 sitemap
  if (resolved.kind !== "subdomain" || !resolved.tenant) return [];
  if (isSearchExcluded(resolved.tenant)) return [];
  // 경로 방식 교회의 대표 주소는 루트 sitemap 에 있다. 서브도메인 sitemap 은 비워 주소가 갈리지 않게 한다.
  if (isPathMode(resolved.tenant)) return [];

  const church = await fetchPublicChurch(resolved.tenant);
  // 미공개 사이트는 색인 대상이 아님
  if (!church || !church.isPublished) return [];

  const prefix = await getTenantPathPrefix(resolved.tenant);
  const base = `${origin}${prefix}`;
  return churchPageEntries(base, church.enabledPages, now);
}
