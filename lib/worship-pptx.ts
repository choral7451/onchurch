import type { WorshipOrderItem } from "@/lib/api-client";

// 예배 순서 → PPT(.pptx). 브라우저에서 만들어 바로 내려받는다.
// 찬송 가사·성경 본문은 넣지 않고 제목과 장절만 넣는다(저작권 허락을 받은 뒤 추가).

export type WorshipPptInput = {
  churchName: string;
  serviceName: string;
  // YYYY-MM-DD. 비어 있으면 표지에 날짜를 넣지 않는다.
  serviceDate: string;
  items: WorshipOrderItem[];
  // "#rrggbb"
  colors: { main: string; point: string };
  logoUrl: string | null;
};

const FONT = "맑은 고딕";
// 16:9 와이드(13.33 x 7.5 인치)
const W = 13.33;

// 긴 글이 슬라이드 밖으로 나가지 않도록 글자 수에 맞춰 크기를 줄인다.
function fitSize(text: string, steps: [number, number][], min: number): number {
  return steps.find(([max]) => text.length <= max)?.[1] ?? min;
}

function dateLabel(ymd: string): string {
  const m = ymd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[1]}년 ${Number(m[2])}월 ${Number(m[3])}일` : "";
}

// 로고를 PNG 로 바꿔 담는다(PPT 는 webp 를 못 여는 경우가 있다). 불러오지 못하면 로고 없이 만든다.
async function loadLogo(url: string): Promise<{ data: string; ratio: number } | null> {
  try {
    // 저장소(S3)를 바로 읽으면 CORS 로 막혀서 우리 도메인의 이미지 경로를 거친다(next.config.ts images).
    const res = await fetch(`/_next/image?url=${encodeURIComponent(url)}&w=640&q=75`);
    if (!res.ok) return null;
    const bitmap = await createImageBitmap(await res.blob());
    const scale = Math.min(1, 600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return { data: canvas.toDataURL("image/png"), ratio: bitmap.width / bitmap.height };
  } catch {
    return null;
  }
}

export async function downloadWorshipPptx(input: WorshipPptInput): Promise<void> {
  const [{ default: PptxGenJS }, logo] = await Promise.all([
    import("pptxgenjs"),
    input.logoUrl ? loadLogo(input.logoUrl) : Promise.resolve(null),
  ]);
  const main = input.colors.main.replace("#", "");
  const point = input.colors.point.replace("#", "");
  const pptx = new PptxGenJS();
  pptx.layout = "LAYOUT_WIDE";
  pptx.title = `${input.churchName} ${input.serviceName}`.trim();

  const cover = pptx.addSlide();
  cover.background = { color: main };
  if (logo) {
    // 어두운 배경에서도 로고가 보이도록 흰 판 위에 올린다.
    const h = logo.ratio > 3 ? 3 / logo.ratio : 1;
    const w = h * logo.ratio;
    cover.addShape("roundRect", { x: (W - w) / 2 - 0.2, y: 0.8, w: w + 0.4, h: h + 0.4, fill: { color: "FFFFFF" }, rectRadius: 0.12 });
    cover.addImage({ data: logo.data, x: (W - w) / 2, y: 1, w, h });
  }
  cover.addText(input.serviceName, { x: 0.7, y: 2.7, w: W - 1.4, h: 1.5, align: "center", valign: "middle", fontFace: FONT, fontSize: fitSize(input.serviceName, [[14, 60], [24, 48]], 36), bold: true, color: "FFFFFF" });
  const date = dateLabel(input.serviceDate);
  if (date) cover.addText(date, { x: 0.7, y: 4.3, w: W - 1.4, h: 0.7, align: "center", valign: "middle", fontFace: FONT, fontSize: 26, color: "FFFFFF" });
  if (input.churchName) cover.addText(input.churchName, { x: 0.7, y: 6.3, w: W - 1.4, h: 0.6, align: "center", valign: "middle", fontFace: FONT, fontSize: 22, color: "FFFFFF" });

  for (const { item, detail, leader } of input.items) {
    const slide = pptx.addSlide();
    slide.background = { color: "FFFFFF" };
    slide.addShape("rect", { x: 0, y: 0, w: W, h: 0.22, fill: { color: main } });
    if (detail) {
      slide.addText(item, { x: 0.7, y: 1.2, w: W - 1.4, h: 0.9, align: "center", valign: "middle", fontFace: FONT, fontSize: fitSize(item, [[20, 34]], 26), bold: true, color: point });
      slide.addText(detail, { x: 0.7, y: 2.2, w: W - 1.4, h: 3, align: "center", valign: "middle", fontFace: FONT, fontSize: fitSize(detail, [[14, 60], [28, 48], [60, 36]], 28), bold: true, color: main });
    } else {
      slide.addText(item, { x: 0.7, y: 2, w: W - 1.4, h: 3, align: "center", valign: "middle", fontFace: FONT, fontSize: fitSize(item, [[12, 66], [24, 50]], 36), bold: true, color: main });
    }
    if (leader) slide.addText(leader, { x: 0.7, y: 5.5, w: W - 1.4, h: 0.8, align: "center", valign: "middle", fontFace: FONT, fontSize: 28, color: "4A5568" });
  }

  const safeName = [input.serviceDate, input.serviceName].filter(Boolean).join(" ").replace(/[\\/:*?"<>|]/g, "").trim();
  await pptx.writeFile({ fileName: `${safeName || "예배"}.pptx` });
}
