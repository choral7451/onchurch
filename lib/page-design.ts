import type { PublicChurch } from "@/lib/public-site";
import { decodeDesignPreview, normalizeSiteDesign, resolvePageDesign, type PageDesignKey } from "@/lib/site-design";

// 메뉴 페이지가 쓸 모양. 관리자 미리보기(?design= 초안)가 있으면 그 값을, 없으면 저장된 디자인 설정을 따른다.
export function pageDesignOf(church: PublicChurch | null, design: string | string[] | undefined, key: PageDesignKey): string {
  const preview = decodeDesignPreview(design);
  return resolvePageDesign(preview ? preview.design : normalizeSiteDesign(church?.siteDesign), key);
}
