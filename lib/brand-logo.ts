// 교단 기본 로고 중 그림 주변 여백이 큰 것은 같은 크기 칸에서 작아 보이므로 공개 사이트에서 따로 키워 보여준다.
// 대한예수교장로회(통합) 로고: 600×600 캔버스에서 그림이 가로 44%·세로 68%만 차지하고 살짝 위로 치우쳐 있다.
const PCK_LOGO_KEY = "vRdPYqpdur3.1778733691840";

export function brandLogoClassName(logoUrl: string | null | undefined): string {
  return logoUrl?.includes(PCK_LOGO_KEY) ? "brand-logo brand-logo-pck" : "brand-logo";
}
