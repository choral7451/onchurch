import { onchurchWorshipPpt, type WorshipOrderItem } from "@/lib/api-client";
import { BODY_TEXT, isCongregation, layoutText, type ContentBlock } from "@/lib/worship-materials";
import { BODY_FONT, SLIDE_H as H, SLIDE_W as W, type Decor, type WorshipTemplate } from "@/lib/worship-templates";

// 예배 순서 → PPT(.pptx). 서버를 거치지 않고 브라우저에서 만든다.

export type WorshipPptInput = {
  churchName: string;
  serviceName: string;
  // YYYY-MM-DD. 비어 있으면 표지에 날짜를 넣지 않는다.
  serviceDate: string;
  items: (WorshipOrderItem & { blocks: ContentBlock[] })[];
  template: WorshipTemplate;
  logoUrl: string | null;
};

const PT = 72; // 1인치 = 72pt
// 본문 영역(인치)
const BODY_Y = 1.4;
const BODY_H = BODY_TEXT.height / PT;

// 긴 글이 슬라이드 밖으로 나가지 않도록 글자 수에 맞춰 크기를 줄인다.
function fitSize(text: string, steps: [number, number][], min: number): number {
  return steps.find(([max]) => text.length <= max)?.[1] ?? min;
}

function dateLabel(ymd: string): string {
  const m = ymd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[1]}년 ${Number(m[2])}월 ${Number(m[3])}일` : "";
}

// 악보 이미지를 슬라이드에 맞는 크기의 JPG 로 바꾼다. 읽지 못하면 빠진 채로 만들지 않고 알려 준다.
async function imageData(file: Blob): Promise<{ data: string; ratio: number }> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    const name = file instanceof File ? `‘${file.name.normalize("NFC")}’ ` : "";
    throw new Error(`${name}이미지를 읽지 못했어요. 파일을 확인해 주세요.`);
  }
  const scale = Math.min(1, 1920 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d");
  if (ctx) {
    // 배경이 투명한 악보가 검게 나오지 않도록 흰색을 먼저 깐다.
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  }
  const ratio = bitmap.width / bitmap.height;
  bitmap.close();
  return { data: canvas.toDataURL("image/jpeg", 0.9), ratio };
}

async function loadReadingImage(id: string, title: string, page: number) {
  try {
    const res = await fetch(`https://drive.usercontent.google.com/download?id=${id}&export=download`, {
      referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok || res.headers.get("content-type")?.split(";")[0] !== "image/jpeg") throw new Error();
    return await imageData(await res.blob());
  } catch {
    throw new Error(`${title} 이미지 ${page}쪽을 불러오지 못했어요. 공유 폴더와 연결 상태를 확인해 주세요.`);
  }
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

export function downloadFile(file: Blob, fileName: string): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // 바로 지우면 내려받기가 시작되지 않는 브라우저가 있다.
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export async function createWorshipPptx(input: WorshipPptInput): Promise<{ file: Blob; fileName: string }> {
  const [{ default: PptxGenJS }, logo] = await Promise.all([
    import("pptxgenjs"),
    input.logoUrl ? loadLogo(input.logoUrl) : Promise.resolve(null),
  ]);
  const { cover: coverStyle, page: pageStyle, titleFont, align, left } = input.template;
  const pptx = new PptxGenJS();
  pptx.layout = "LAYOUT_WIDE";
  pptx.title = `${input.churchName} ${input.serviceName}`.trim();

  const addSlide = (style: { bg: string; decor: Decor[] }) => {
    const slide = pptx.addSlide();
    slide.background = { color: style.bg };
    for (const d of style.decor) {
      const box = { x: d.x, y: d.y, w: d.w, h: d.h };
      if ("fill" in d) slide.addShape("rect", { ...box, fill: { color: d.fill } });
      else slide.addShape("rect", { ...box, line: { color: d.line, width: d.width } });
    }
    return slide;
  };
  // 표지와 순서 제목에 공통으로 쓰는 글 상자
  const heading = { x: left, w: W - left - 0.8, margin: 0, align, valign: "middle", fontFace: titleFont } as const;

  const cover = addSlide(coverStyle);
  if (logo) {
    // 어두운 배경에서도 로고가 보이도록 흰 판 위에 올린다.
    const h = logo.ratio > 3 ? 3 / logo.ratio : 1;
    const w = h * logo.ratio;
    const x = align === "left" ? left + 0.2 : (W - w) / 2;
    cover.addShape("roundRect", { x: x - 0.2, y: 0.8, w: w + 0.4, h: h + 0.4, fill: { color: "FFFFFF" }, rectRadius: 0.12 });
    cover.addImage({ data: logo.data, x, y: 1, w, h });
  }
  cover.addText(input.serviceName, { ...heading, y: 2.7, h: 1.5, fontSize: fitSize(input.serviceName, [[14, 60], [24, 48]], 36), bold: true, color: coverStyle.title });
  const date = dateLabel(input.serviceDate);
  if (date) cover.addText(date, { ...heading, y: 4.3, h: 0.7, fontSize: 26, color: coverStyle.sub });
  if (input.churchName) cover.addText(input.churchName, { ...heading, y: 6.1, h: 0.6, fontSize: 22, color: coverStyle.sub });

  for (const { item, detail, leader, blocks } of input.items) {
    const slide = addSlide(pageStyle);
    if (detail) {
      slide.addText(item, { ...heading, y: 1.2, h: 0.9, fontSize: fitSize(item, [[20, 34]], 26), bold: true, color: pageStyle.label });
      slide.addText(detail, { ...heading, y: 2.2, h: 3, fontSize: fitSize(detail, [[14, 60], [28, 48], [60, 36]], 28), bold: true, color: pageStyle.title });
    } else {
      slide.addText(item, { ...heading, y: 2, h: 3, fontSize: fitSize(item, [[12, 66], [24, 50]], 36), bold: true, color: pageStyle.title });
    }
    if (leader) slide.addText(leader, { ...heading, y: 5.5, h: 0.8, fontSize: 28, color: pageStyle.muted });

    for (const block of blocks) {
      if ("hymn" in block) {
        for (let page = 1; page <= block.pages; page++) {
          try {
            const { data } = await onchurchWorshipPpt.hymnSlide(block.hymn, page);
            pptx.addSlide().addImage({ data, x: 0, y: 0, w: W, h: H });
          } catch {
            throw new Error(`${block.title} 악보 ${page}쪽을 불러오지 못했어요. 연결 상태를 확인해 주세요.`);
          }
        }
        continue;
      }
      if ("images" in block || "driveImageIds" in block) {
        const count = "images" in block ? block.images.length : block.driveImageIds.length;
        for (let index = 0; index < count; index++) {
          const { data, ratio } = "images" in block
            ? await imageData(block.images[index])
            : await loadReadingImage(block.driveImageIds[index], block.title, index + 1);
          const w = Math.min(W, H * ratio);
          const h = w / ratio;
          const sheet = pptx.addSlide();
          sheet.background = { color: "FFFFFF" };
          sheet.addImage({ data, x: (W - w) / 2, y: (H - h) / 2, w, h });
        }
        continue;
      }
      const { labeled, centered, spacing, pages } = layoutText(block);
      // 줄마다 문단을 나눈다. pptxgenjs 의 softBreakBefore 는 잘못된 XML 을 만들어 PowerPoint 가 파일을 복구하려 하므로 쓰지 않는다.
      const textStyle = { fontFace: BODY_FONT, fontSize: BODY_TEXT.size, lineSpacing: spacing.line, color: pageStyle.text };
      const longestLabel = Math.max(0, ...pages.flat().map((r) => r.label.length));
      const labelW = !block.verses || longestLabel > 3 ? 1.4 : 0.9;
      for (const page of pages) {
        const body = addSlide(pageStyle);
        body.addText(block.title, { x: 0.8, y: 0.5, w: W - 1.6, h: 0.65, margin: 0, align: centered ? "center" : "left", valign: "middle", fontFace: titleFont, fontSize: fitSize(block.title, [[30, 24]], 18), bold: true, color: pageStyle.label });
        const textX = labeled ? 0.8 + labelW : 0.8;
        // 간격은 문단 간격으로 넣는다. 표의 행 높이로 만들면 이를 무시하는 프로그램에서 절이 붙어 보인다.
        const gapAfter = (i: number) => (i < page.length - 1 ? spacing.gap : 0);
        if (labeled) {
          // 번호·역할은 왼쪽 상자에 따로 넣고, 본문 줄 수만큼 아래를 띄워 다음 절의 첫 줄과 높이를 맞춘다.
          body.addText(
            page.map((row, i) => ({
              text: row.label || "\u00a0",
              options: { breakLine: true, paraSpaceAfter: (row.lines.length - 1) * spacing.line + gapAfter(i) },
            })),
            { x: 0.8, y: BODY_Y, w: labelW, h: BODY_H, margin: 0, align: "left", valign: "top", fontFace: BODY_FONT, fontSize: 22, lineSpacing: spacing.line, bold: true, color: pageStyle.label },
          );
        }
        body.addText(
          page.flatMap((row, i) =>
            row.lines.map((text, k) => ({
              text,
              options: { breakLine: true, bold: isCongregation(row.label), paraSpaceAfter: k === row.lines.length - 1 ? gapAfter(i) : 0 },
            })),
          ),
          { ...textStyle, x: textX, y: BODY_Y, w: W - 0.8 - textX, h: BODY_H, margin: 0, align: centered ? "center" : "left", valign: centered ? "middle" : "top" },
        );
      }
    }
  }

  const safeName = [input.serviceDate, input.serviceName].filter(Boolean).join(" ").replace(/[\\/:*?"<>|]/g, "").trim();
  const data = (await pptx.write({ outputType: "arraybuffer" })) as ArrayBuffer;
  return {
    file: new Blob([data], { type: "application/vnd.openxmlformats-officedocument.presentationml.presentation" }),
    fileName: `${safeName || "예배"}.pptx`,
  };
}
