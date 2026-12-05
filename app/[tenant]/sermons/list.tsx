"use client";

import { useEffect, useState } from "react";
import { SermonCard } from "@/components/sermon-card";
import type { Sermon } from "@/lib/types";
import { parseYouTubeId, youtubeEmbedUrl, youtubeThumbnail } from "@/lib/youtube";
import { Icon } from "@/components/icons";
import { type Lang, pick } from "@/lib/i18n";

type Props = {
  sermons: Sermon[];
  filters: string[];
  lang?: Lang;
  // "featured": 맨 위 설교를 크게, 나머지는 작은 썸네일 목록. 그 외는 카드 격자.
  design?: string;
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

// 영상이 있는 설교만 눌러서 재생한다(카드형과 같은 규칙).
function playProps(sermon: Sermon, onPlay: (s: Sermon) => void) {
  if (!parseYouTubeId(sermon.videoUrl)) return {};
  return {
    role: "button" as const,
    tabIndex: 0,
    onClick: () => onPlay(sermon),
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPlay(sermon); }
    },
  };
}

function SermonMeta({ sermon }: { sermon: Sermon }) {
  return (
    <div className="sermon-meta">
      {sermon.pastor && <span>{sermon.pastor}</span>}
      {sermon.pastor && sermon.date && <span className="dot" />}
      {sermon.date && <span>{sermon.date}</span>}
    </div>
  );
}

export function SermonsList({ sermons, filters, lang = "ko", design }: Props) {
  const t = pick(lang, {
    ko: { searchPlaceholder: "제목·설교자·카테고리 검색", searchLabel: "설교 검색", noResults: "검색 결과가 없습니다.", close: "닫기", latest: "최신 설교", watch: "말씀 영상 보기", past: "지난 설교" },
    en: { searchPlaceholder: "Search by title, speaker, category", searchLabel: "Search sermons", noResults: "No results found.", close: "Close", latest: "Latest", watch: "Watch", past: "Past sermons" },
  });
  const [filter, setFilter] = useState<string>(filters[0] ?? "전체");
  const [query, setQuery] = useState("");
  const [active, setActive] = useState<Sermon | null>(null);
  const q = query.trim().toLowerCase();
  const filtered = sermons.filter((s) => {
    if (filter !== "전체" && s.series !== filter) return false;
    if (!q) return true;
    return (
      s.title.toLowerCase().includes(q) ||
      s.pastor.toLowerCase().includes(q) ||
      s.series.toLowerCase().includes(q)
    );
  });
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
      <div className="sermon-toolbar">
        <div className="chips" style={{ marginBottom: 0 }}>
          {filters.map((f) => (
            <div key={f} className={`chip ${filter === f ? "active" : ""}`} onClick={() => setFilter(f)}>{f}</div>
          ))}
        </div>
        <input
          type="search"
          className="sermon-search"
          placeholder={t.searchPlaceholder}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label={t.searchLabel}
        />
      </div>

      {design === "featured" && filtered.length > 0 ? (
        <>
          <div className={`sermon-feature ${parseYouTubeId(filtered[0].videoUrl) ? "clickable" : ""}`} {...playProps(filtered[0], setActive)}>
            <Thumb sermon={filtered[0]} big />
            <div className="sermon-feature-body">
              <span className="sermon-feature-tag">{filtered[0].series === "미분류" ? t.latest : filtered[0].series}</span>
              <h2 className="sermon-feature-title">{filtered[0].title}</h2>
              <SermonMeta sermon={filtered[0]} />
              {parseYouTubeId(filtered[0].videoUrl) && <span className="btn btn-primary sermon-feature-btn">{t.watch}</span>}
            </div>
          </div>
          {filtered.length > 1 && (
            <>
              <h2 className="sermon-rows-heading">{t.past}</h2>
              <div className="sermon-rows">
                {filtered.slice(1).map((s, i) => (
                  <div key={`${s.title}-${i}`} className={`sermon-row ${parseYouTubeId(s.videoUrl) ? "clickable" : ""}`} {...playProps(s, setActive)}>
                    <Thumb sermon={s} />
                    <div style={{ minWidth: 0 }}>
                      <div className="sermon-row-title">{s.title}</div>
                      <SermonMeta sermon={s} />
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </>
      ) : (
      <div className="sermons-list-grid">
        {filtered.length === 0 ? (
          <p style={{ gridColumn: "1 / -1", color: "var(--muted)", textAlign: "center", padding: "32px 0" }}>
            {t.noResults}
          </p>
        ) : (
          filtered.map((s, i) => <SermonCard key={`${s.title}-${i}`} sermon={s} onPlay={setActive} />)
        )}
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
              aria-label={t.close}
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
