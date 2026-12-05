"use client";

import { useEffect, useState } from "react";
import { SermonCard } from "@/components/sermon-card";
import type { Sermon } from "@/lib/types";
import { parseYouTubeId, youtubeEmbedUrl, youtubeThumbnail } from "@/lib/youtube";
import { Icon } from "@/components/icons";

type Props = {
  sermons: Sermon[];
  // "featured": 맨 위 설교를 크게, 나머지는 작은 썸네일 목록(홈 말씀 '최신 설교 크게').
  layout?: "featured";
  labels?: { latest: string; watch: string; past: string };
};

function Thumb({ sermon, big }: { sermon: Sermon; big?: boolean }) {
  const ytId = parseYouTubeId(sermon.videoUrl);
  return (
    <div className={`sermon-thumb ${sermon.grad}`}>
      {ytId && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={youtubeThumbnail(ytId)} alt="" className="sermon-thumb-img" />
      )}
      {ytId && big && <div className="play-btn"><Icon.play /></div>}
    </div>
  );
}

function Meta({ sermon }: { sermon: Sermon }) {
  return (
    <div className="sermon-meta">
      {sermon.pastor && <span>{sermon.pastor}</span>}
      {sermon.pastor && sermon.date && <span className="dot" />}
      {sermon.date && <span>{sermon.date}</span>}
    </div>
  );
}

export function SermonFeatureGrid({ sermons, layout, labels }: Props) {
  const [active, setActive] = useState<Sermon | null>(null);
  const activeId = parseYouTubeId(active?.videoUrl);

  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setActive(null); };
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", onKey);
    };
  }, [active]);

  return (
    <>
      {layout === "featured" && sermons[0] ? (
        <>
          {(() => {
            const head = sermons[0];
            const playable = !!parseYouTubeId(head.videoUrl);
            return (
              <div
                className={`sermon-feature ${playable ? "clickable" : ""}`}
                role={playable ? "button" : undefined}
                tabIndex={playable ? 0 : undefined}
                onClick={playable ? () => setActive(head) : undefined}
                onKeyDown={playable ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setActive(head); } } : undefined}
              >
                <Thumb sermon={head} big />
                <div className="sermon-feature-body">
                  <span className="sermon-feature-tag">{labels?.latest ?? "최신 설교"}</span>
                  <h3 className="sermon-feature-title">{head.title}</h3>
                  <Meta sermon={head} />
                  {playable && <span className="btn btn-primary sermon-feature-btn">{labels?.watch ?? "말씀 영상 보기"}</span>}
                </div>
              </div>
            );
          })()}
          {sermons.length > 1 && (
            <>
              <div className="sermon-rows-heading">{labels?.past ?? "지난 설교"}</div>
              <div className="sermon-rows">
                {sermons.slice(1).map((s, i) => {
                  const playable = !!parseYouTubeId(s.videoUrl);
                  return (
                    <div
                      key={`${s.title}-${i}`}
                      className={`sermon-row ${playable ? "clickable" : ""}`}
                      role={playable ? "button" : undefined}
                      tabIndex={playable ? 0 : undefined}
                      onClick={playable ? () => setActive(s) : undefined}
                      onKeyDown={playable ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setActive(s); } } : undefined}
                    >
                      <Thumb sermon={s} />
                      <div style={{ minWidth: 0 }}>
                        <div className="sermon-row-title">{s.title}</div>
                        <Meta sermon={s} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </>
      ) : (
        <div className="sermon-grid">
          {sermons[0] && <SermonCard sermon={sermons[0]} feat onPlay={setActive} />}
          {sermons[1] && <SermonCard sermon={sermons[1]} onPlay={setActive} />}
          {sermons[2] && <SermonCard sermon={sermons[2]} onPlay={setActive} />}
        </div>
      )}

      {active && activeId && (
        <div
          className="sermon-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={active.title}
          onClick={() => setActive(null)}
        >
          <div className="sermon-modal" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="sermon-modal-close"
              aria-label="닫기"
              onClick={() => setActive(null)}
            >
              ×
            </button>
            <div className="sermon-modal-video">
              <iframe
                src={youtubeEmbedUrl(activeId)}
                title={active.title}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                allowFullScreen
              />
            </div>
            <div className="sermon-modal-meta">
              <div className="sermon-series">{active.series}</div>
              <div className="sermon-modal-title">{active.title}</div>
              <div className="sermon-meta">
                {active.pastor && <span>{active.pastor}</span>}
                {active.pastor && active.date && <span className="dot" />}
                {active.date && <span>{active.date}</span>}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
