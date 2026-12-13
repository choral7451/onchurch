import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { fetchPublicChurch } from "@/lib/public-site";
import { fetchPublicPastor, buildChurchMetadata } from "@/lib/seo";
import { getPathPrefix } from "@/lib/path-prefix";
import { normalizeLang } from "@/lib/i18n";
import { resolveTemplateHome } from "@/components/templates/registry";
import { DefaultHome } from "@/components/templates/default/home";
import { MixedHome } from "@/components/templates/mixed-home";
import { SiteColorStyle } from "@/components/site-color-style";
import { decodeDesignPreview, normalizeSiteDesign } from "@/lib/site-design";
import { enableSampleContent } from "@/lib/site-sample";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata({ params, searchParams }: { params: Promise<{ tenant: string }>; searchParams: SearchParams }): Promise<Metadata> {
  const { tenant } = await params;
  const church = await fetchPublicChurch(tenant);
  if (!church) return { title: "Not Found", robots: { index: false, follow: false } };
  const pastor = await fetchPublicPastor(tenant);
  const meta = buildChurchMetadata(church, pastor, { path: "" });
  // 관리자 디자인 미리보기(?design=)는 저장 전 초안이므로 색인하지 않는다.
  if ((await searchParams).design) return { ...meta, robots: { index: false, follow: false } };
  return meta;
}

export default async function TenantHome({ params, searchParams }: { params: Promise<{ tenant: string }>; searchParams: SearchParams }) {
  const { tenant } = await params;
  const church = await fetchPublicChurch(tenant);
  if (!church) notFound();

  const lang = normalizeLang(church.siteLang);
  const pathPrefix = await getPathPrefix(tenant);

  // 관리자 '디자인' 화면의 미리보기: 저장 전 초안을 쿼리로 받아 그 설정으로 렌더한다(저장하지 않음).
  const preview = decodeDesignPreview((await searchParams).design);
  // 관리자 디자인 미리보기: 아직 글·사진이 없는 섹션도 어떻게 보일지 알 수 있게 예시 콘텐츠로 채운다.
  if (preview) enableSampleContent();
  const siteDesign = preview ? preview.design : normalizeSiteDesign(church.siteDesign);

  // 초안의 메뉴 켜기/끄기·빠른 이동 설정을 저장 없이 홈에 반영한다.
  const previewChurch = preview?.site
    ? {
        ...church,
        enabledPages: preview.site.pages,
        homeQuickLinks: preview.site.quick.keys,
        homeCustomLink: preview.site.quick.custom,
        youtubeUrl: preview.site.quick.youtube,
        instagramUrl: preview.site.quick.instagram,
      }
    : church;

  // 홈에는 보이는 제목 태그가 없어(히어로는 배너 제목, 교회 이름은 모든 페이지 공통 머리글) 검색엔진·화면 읽기용 h1 을 둔다.
  const heading = <h1 className="sr-only">{church.name}</h1>;

  // 디자인 설정(섹션별 기본/모던·색)이 있는 교회만 섞어 그린다. 미설정 교회는 아래 기존 경로 그대로(영향 없음).
  if (siteDesign || preview) {
    return (
      <>
        {heading}
        {preview && <SiteColorStyle colors={siteDesign?.colors} />}
        <MixedHome church={previewChurch} tenant={tenant} lang={lang} pathPrefix={pathPrefix} design={siteDesign} order={preview?.order ?? church.homeSectionOrder} />
      </>
    );
  }

  // 레지스트리에 등록된 템플릿이면 해당 홈으로 렌더. 미지정/미등록 값은 기본(default) 홈으로 폴백.
  const TemplateHome = resolveTemplateHome(church.siteTemplate);
  if (TemplateHome) {
    return (
      <>
        {heading}
        <TemplateHome church={church} tenant={tenant} lang={lang} pathPrefix={pathPrefix} />
      </>
    );
  }
  return (
    <>
      {heading}
      <DefaultHome church={church} tenant={tenant} lang={lang} pathPrefix={pathPrefix} />
    </>
  );
}
