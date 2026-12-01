// 예배 PPT 템플릿. 화면의 미리보기(SVG)와 실제 PPT 가 같은 색·도형을 쓴다.

// 16:9 와이드(인치)
export const SLIDE_W = 13.33;
export const SLIDE_H = 7.5;

const GOTHIC = "맑은 고딕";
const BATANG = "바탕";

/** 배경 도형. fill 은 채운 사각형, line 은 테두리만 있는 사각형(두께는 pt). 색은 # 없는 6자리. */
export type Decor = { x: number; y: number; w: number; h: number } & ({ fill: string } | { line: string; width: number });

type Surface = { bg: string; decor: Decor[] };

export type WorshipTemplate = {
  id: string;
  name: string;
  hint: string;
  // 표지·순서 제목의 글꼴. 본문은 멀리서도 잘 보이도록 항상 고딕이다.
  titleFont: string;
  // 표지·순서 제목의 정렬과 왼쪽 여백
  align: "left" | "center";
  left: number;
  cover: Surface & { title: string; sub: string };
  page: Surface & { title: string; label: string; text: string; muted: string };
};

export const BODY_FONT = GOTHIC;
export const DEFAULT_TEMPLATE_ID = "church";

/** 교회 색("#rrggbb")을 반영한 템플릿 목록 */
export function worshipTemplates(colors: { main: string; point: string }): WorshipTemplate[] {
  const main = colors.main.replace("#", "");
  const point = colors.point.replace("#", "");
  return [
    {
      id: DEFAULT_TEMPLATE_ID,
      name: "교회 색",
      hint: "홈페이지 색 그대로",
      titleFont: GOTHIC,
      align: "center",
      left: 0.8,
      cover: { bg: main, decor: [], title: "FFFFFF", sub: "FFFFFF" },
      page: {
        bg: "FFFFFF",
        decor: [{ x: 0, y: 0, w: SLIDE_W, h: 0.22, fill: main }],
        title: main, label: point, text: "1A202C", muted: "5A6678",
      },
    },
    {
      id: "night",
      name: "밤",
      hint: "어두운 예배당에서 또렷하게",
      titleFont: GOTHIC,
      align: "center",
      left: 0.8,
      cover: {
        bg: "14213D",
        decor: [{ x: SLIDE_W / 2 - 0.6, y: 5.35, w: 1.2, h: 0.05, fill: "F2C879" }],
        title: "FFFFFF", sub: "D5DDEC",
      },
      page: { bg: "14213D", decor: [], title: "FFFFFF", label: "F2C879", text: "FFFFFF", muted: "AEBBD2" },
    },
    {
      id: "classic",
      name: "클래식",
      hint: "테두리와 바탕체 제목",
      titleFont: BATANG,
      align: "center",
      left: 0.8,
      cover: {
        bg: "23443A",
        decor: [
          { x: 0.35, y: 0.35, w: SLIDE_W - 0.7, h: SLIDE_H - 0.7, line: "C9D8C5", width: 2.25 },
          { x: 0.48, y: 0.48, w: SLIDE_W - 0.96, h: SLIDE_H - 0.96, line: "C9D8C5", width: 0.75 },
        ],
        title: "FFFFFF", sub: "DDE8DA",
      },
      page: {
        bg: "F3F7F2",
        decor: [{ x: 0.2, y: 0.2, w: SLIDE_W - 0.4, h: SLIDE_H - 0.4, line: "8CA894", width: 1.25 }],
        title: "23443A", label: "8A3348", text: "1D2B26", muted: "53675E",
      },
    },
    {
      id: "dawn",
      name: "새벽",
      hint: "연한 하늘색, 왼쪽 정렬 제목",
      titleFont: GOTHIC,
      align: "left",
      left: 1.2,
      cover: {
        bg: "DCEBF5",
        decor: [
          { x: 0, y: 0, w: 0.4, h: 4.6, fill: "2F6690" },
          { x: 0, y: 4.6, w: 0.4, h: SLIDE_H - 4.6, fill: "F0A58F" },
        ],
        title: "173F5F", sub: "35566F",
      },
      page: {
        bg: "F6FAFD",
        decor: [
          { x: 0, y: 0, w: 0.2, h: 4.6, fill: "2F6690" },
          { x: 0, y: 4.6, w: 0.2, h: SLIDE_H - 4.6, fill: "F0A58F" },
        ],
        title: "173F5F", label: "2F6690", text: "1B2A36", muted: "566B7B",
      },
    },
  ];
}
