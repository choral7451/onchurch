import type { CSSProperties } from "react";

// 랜딩의 3D 장식(광택 구슬·입체 십자가·금색 동전·구슬 띠). 그림 파일 없이 CSS 로 그린다. 모두 장식이라 스크린리더에서 숨긴다.

export type OrbTone = "blue" | "sky" | "navy" | "white" | "gold";

export function Orb({ tone, className = "", style }: { tone: OrbTone; className?: string; style?: CSSProperties }) {
  return <span className={`l3-orb l3-orb-${tone} ${className}`} style={style} aria-hidden="true" />;
}

const CROSS_LAYERS = 18;

/** 같은 십자가 모양을 1.6px 간격으로 겹겹이 쌓아 두께를 만든다(맨 앞·뒤만 밝은 면). */
export function Cross3D({ className = "" }: { className?: string }) {
  return (
    <div className={`l3-cross-stage ${className}`} aria-hidden="true">
      <div className="l3-cross">
        {Array.from({ length: CROSS_LAYERS }, (_, i) => {
          const t = i / (CROSS_LAYERS - 1);
          return (
            <div
              key={i}
              className={`l3-cross-layer${i === CROSS_LAYERS - 1 ? " face" : ""}`}
              style={{ transform: `translateZ(${(i - CROSS_LAYERS / 2) * 1.6}px)`, ["--f" as string]: `hsl(214 32% ${62 + t * 18}%)` }}
            >
              <i /><i />
            </div>
          );
        })}
        <div className="l3-cross-layer face" style={{ transform: "translateZ(-15px) rotateY(180deg)" }}><i /><i /></div>
      </div>
    </div>
  );
}

const COIN_LAYERS = 14;

export function Coin3D() {
  return (
    <div className="l3-coin" aria-hidden="true">
      {Array.from({ length: COIN_LAYERS }, (_, i) => (
        <span key={i} className={i === COIN_LAYERS - 1 ? "top" : undefined} style={{ transform: `translateZ(${(i - COIN_LAYERS / 2) * 1.5}px)` }} />
      ))}
      <span className="top" style={{ transform: "translateZ(-11px) rotateY(180deg)" }} />
    </div>
  );
}

const RIBBON_TONES: OrbTone[] = ["blue", "sky", "white", "navy", "blue", "sky", "gold"];

/** 구슬 띠 한 벌. count 개를 고르게 놓고, 크기는 minSize~maxSize, 물결 높이는 wave(px). */
/** unit: 크기 단위(px 또는 vw — 모바일은 화면 너비에 맞춰 이웃 구슬과 살짝 겹치게). */
function RibbonSet({ count, minSize, maxSize, wave, unit, className }: { count: number; minSize: number; maxSize: number; wave: number; unit: "px" | "vw"; className: string }) {
  return (
    <div className={`l3-ribbon ${className}`} aria-hidden="true">
      {Array.from({ length: count }, (_, i) => {
        const x = (i + 0.5) / count;
        const size = +(minSize + Math.abs(Math.sin(i * 1.7)) * (maxSize - minSize)).toFixed(2);
        const sz = `${size}${unit}`;
        return (
          <Orb
            key={i}
            tone={RIBBON_TONES[(i * 5) % RIBBON_TONES.length]}
            className={unit === "vw" ? "l3-wave" : `l3-bob${i % 3 ? ` l3-d${(i % 3) + 1}` : ""}`}
            style={{ animationDelay: unit === "vw" ? `${(-i * 0.3).toFixed(1)}s` : undefined, width: sz, height: sz, left: `calc(${(x * 100).toFixed(2)}% - ${size / 2}${unit})`, top: `calc(${Math.round(48 + Math.sin(x * Math.PI * 2.4) * wave)}px - ${size / 2}${unit})` }}
          />
        );
      })}
    </div>
  );
}

/** 마지막 CTA 아래로 구슬이 물결처럼 이어진 띠. PC 는 크고 촘촘히, 모바일은 화면 너비 기준으로 이웃과 살짝 겹치는 구슬 줄. */
export function OrbRibbon() {
  return (
    <>
      <RibbonSet count={36} minSize={26} maxSize={60} wave={34} unit="px" className="l3-ribbon-pc" />
      <RibbonSet count={16} minSize={6.6} maxSize={8.6} wave={14} unit="vw" className="l3-ribbon-m" />
    </>
  );
}
