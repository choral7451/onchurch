import type { MetadataRoute } from "next";
import { fetchPublicChurch } from "@/lib/public-site";
import { getSiteOrigin, resolveHost } from "@/lib/seo";
import { isSearchExcluded } from "@/lib/host";

const DISALLOWED_PATHS = ["/admin", "/login", "/signup", "/api/"];

export default async function robots(): Promise<MetadataRoute.Robots> {
  const resolved = await resolveHost();
  const origin = await getSiteOrigin();
  const sitemapUrl = `${origin}/sitemap.xml`;

  // 서비스 랜딩 도메인: 마케팅 페이지는 색인 허용, 인증/관리 영역만 차단
  if (resolved.kind === "root") {
    return {
      rules: [{ userAgent: "*", allow: "/", disallow: DISALLOWED_PATHS }],
      sitemap: sitemapUrl,
      host: origin,
    };
  }

  // 알 수 없는 호스트: 전체 차단
  if (resolved.kind !== "subdomain" || !resolved.tenant) {
    return { rules: [{ userAgent: "*", disallow: "/" }] };
  }

  // 미공개·조회 실패여도 robots.txt 로 막지 않는다. 네이버는 robots.txt 차단을 '수집제한'으로 기억해
  // 공개 뒤에도 한참 수집하지 않는다(공개 전에 수집 요청한 교회가 색인 0 으로 남던 원인).
  // 미공개 페이지는 페이지 쪽에서 404·noindex 로 빠지므로 크롤링을 허용해도 색인되지 않는다.
  const church = await fetchPublicChurch(resolved.tenant);
  if (!church || !church.isPublished) {
    return { rules: [{ userAgent: "*", allow: "/", disallow: DISALLOWED_PATHS }] };
  }

  // 검색 제외 교회: 크롤링은 허용해야 noindex 를 읽고 색인에서 빠진다. sitemap 만 알리지 않는다.
  if (isSearchExcluded(resolved.tenant)) {
    return { rules: [{ userAgent: "*", allow: "/", disallow: DISALLOWED_PATHS }] };
  }

  return {
    rules: [{ userAgent: "*", allow: "/", disallow: DISALLOWED_PATHS }],
    sitemap: sitemapUrl,
    host: origin,
  };
}
