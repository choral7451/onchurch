// 교회 소개 탭 순서. 서버(about_tab_order)에는 이 키들의 배열로 저장되고, 비면 기본 순서.
export const ABOUT_TAB_KEYS = ["greeting", "vision", "history", "staff"] as const;
export type AboutTabKey = (typeof ABOUT_TAB_KEYS)[number];

// 모르는 키·중복을 버리고, 빠진 키는 기본 순서대로 뒤에 붙인다.
export function normalizeAboutTabOrder(order: readonly string[] | null | undefined): AboutTabKey[] {
  const out: AboutTabKey[] = [];
  for (const k of order ?? []) {
    if ((ABOUT_TAB_KEYS as readonly string[]).includes(k) && !out.includes(k as AboutTabKey)) out.push(k as AboutTabKey);
  }
  for (const k of ABOUT_TAB_KEYS) if (!out.includes(k)) out.push(k);
  return out;
}
