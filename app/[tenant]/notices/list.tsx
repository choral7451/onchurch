"use client";

import { LinkedText } from "@/components/linked-text";
import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { onchurchNotice, type Notice } from "@/lib/api-client";
import { type Lang, pick } from "@/lib/i18n";

const ALL = "전체";

function formatDate(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

type Props = {
  slug: string;
  initialNotices: Notice[];
  totalCount: number;
  pageSize: number;
  categories: string[];
  churchName: string;
  lang?: Lang;
  // "card": 고정글은 위에 강조 카드, 나머지는 카드 격자(모바일은 4개씩 더 보기). "list": 제목 중심 목록. 그 외는 게시판 표.
  design?: string;
};

// 카드형 모바일에서 한 번에 보여줄 개수.
const MOBILE_CARDS = 4;

export function NoticesList({ slug, initialNotices, totalCount, pageSize, categories, churchName, lang = "ko", design }: Props) {
  const t = pick(lang, {
    ko: {
      searchPlaceholder: "검색...", noResults: "검색 결과가 없습니다.", empty: "등록된 공지가 없습니다.",
      colNo: "번호", colCat: "분류", colTitle: "제목", colAuthor: "작성자", colDate: "작성일",
      loading: "불러오는 중...", general: "일반", pinned: "고정", close: "닫기", noContent: "내용이 없습니다.", more: "더 보기", notice: "공지",
    },
    en: {
      searchPlaceholder: "Search...", noResults: "No results found.", empty: "No notices yet.",
      colNo: "No.", colCat: "Category", colTitle: "Title", colAuthor: "Author", colDate: "Date",
      loading: "Loading...", general: "General", pinned: "Pinned", close: "Close", noContent: "No content.", more: "Show more", notice: "Notice",
    },
  });
  const [items, setItems] = useState<Notice[]>(initialNotices);
  const [total, setTotal] = useState<number>(totalCount);
  const [page, setPage] = useState<number>(1);
  const [cat, setCat] = useState<string>(categories[0] ?? ALL);
  const [query, setQuery] = useState<string>("");
  const [loading, setLoading] = useState(false);
  // 카테고리/검색 전환 중 표시 — 즉시 스켈레톤으로 바꿔 '바로 넘어간 것처럼' 보이게 한다.
  const [switching, setSwitching] = useState(false);
  const [active, setActive] = useState<Notice | null>(null);
  // 카드형 모바일: 보여줄 카드 수. 분류·검색을 바꾸면 다시 4개부터.
  const [mobileLimit, setMobileLimit] = useState(MOBILE_CARDS);
  const [limitKey, setLimitKey] = useState(`${cat}|${query}`);
  if (limitKey !== `${cat}|${query}`) {
    setLimitKey(`${cat}|${query}`);
    setMobileLimit(MOBILE_CARDS);
  }
  const open = (n: Notice) => ({
    role: "button" as const,
    tabIndex: 0,
    onClick: () => setActive(n),
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setActive(n); }
    },
  });

  const hasMore = items.length < total;

  // 카테고리/검색어 변경 → 서버에서 1페이지부터 다시 조회 (교체).
  // 최초 마운트 시에는 서버에서 받은 initialNotices를 그대로 쓰고 재조회하지 않는다.
  const didMount = useRef(false);
  useEffect(() => {
    if (!didMount.current) {
      didMount.current = true;
      return;
    }
    let cancelled = false;
    const t = setTimeout(() => {
      setLoading(true);
      setSwitching(true);
      onchurchNotice
        .listPublic(slug, { category: cat, keyword: query, page: 1, size: pageSize })
        .then((res) => {
          if (cancelled) return;
          setItems(res.notices ?? []);
          setTotal(res.totalCount ?? 0);
          setPage(1);
        })
        .catch(() => {
          /* 네트워크 오류 시 현재 목록 유지 */
        })
        .finally(() => {
          if (!cancelled) { setLoading(false); setSwitching(false); }
        });
    }, query ? 300 : 0);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [cat, query, slug, pageSize]);

  // 무한스크롤 → 다음 페이지를 이어서 append.
  const loadMore = useCallback(async () => {
    if (loading || switching || !hasMore) return;
    setLoading(true);
    const nextPage = page + 1;
    try {
      const res = await onchurchNotice.listPublic(slug, { category: cat, keyword: query, page: nextPage, size: pageSize });
      setItems((prev) => [...prev, ...(res.notices ?? [])]);
      setTotal(res.totalCount ?? total);
      setPage(nextPage);
    } catch {
      /* 실패 시 다음 교차 시점에 재시도됨 */
    } finally {
      setLoading(false);
    }
  }, [loading, switching, hasMore, page, cat, query, slug, pageSize, total]);

  // 옵저버 콜백이 항상 최신 loadMore를 참조하도록 ref로 보관한다.
  // (loadMore를 의존성에 직접 넣으면 매 페이지 로드마다 옵저버가 재생성되고,
  //  새 옵저버가 '교차 중' 상태를 즉시 다시 보고해 끝 페이지까지 연쇄 호출되는 버그가 생긴다.)
  const loadMoreRef = useRef(loadMore);
  useEffect(() => {
    loadMoreRef.current = loadMore;
  }, [loadMore]);

  const sentinelRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) void loadMoreRef.current();
      },
      { rootMargin: "400px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [hasMore]);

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
      <div className="notices-toolbar" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16, gap: 16, flexWrap: "wrap" }}>
        <div className="chips" style={{ marginBottom: 0 }}>
          {categories.map((c) => (
            <div
              key={c}
              className={`chip ${cat === c ? "active" : ""}`}
              onClick={() => { if (c !== cat) { setSwitching(true); setCat(c); } }}
            >
              {c}
            </div>
          ))}
        </div>
        <div className="notices-search-wrap" style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <div style={{ position: "relative", width: "100%" }}>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.searchPlaceholder}
              style={{
                padding: "9px 14px 9px 36px",
                fontSize: 13,
                border: "1px solid var(--line)",
                borderRadius: 999,
                background: "var(--surface)",
                width: 220,
                fontFamily: "inherit",
              }}
            />
            <span style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: "var(--muted)" }}>
              <Icon.search />
            </span>
          </div>
        </div>
      </div>

      {switching ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {Array.from({ length: 8 }).map((_, i) => (
            <span key={`skel-${i}`} className="skel" aria-hidden="true" style={{ height: 48, width: "100%", borderRadius: 8 }} />
          ))}
        </div>
      ) : items.length === 0 && !loading ? (
        <div style={{ padding: "60px 0", textAlign: "center", color: "var(--muted)" }}>
          {query.trim() ? t.noResults : t.empty}
        </div>
      ) : design === "card" ? (
        <>
          {items.some((n) => n.isPinned) && (
            <div className="notice-pins">
              {items.map((n, i) => n.isPinned && (
                <div key={n.id} className={`notice-pin ${i >= mobileLimit ? "mobile-hidden" : ""}`} {...open(n)}>
                  <span className="notice-pin-cat">📌 {n.category ?? t.notice}</span>
                  <div className="notice-pin-title">{n.title}</div>
                  <div className="notice-pin-meta">{n.author ?? churchName} · {formatDate(n.publishedAt ?? n.createdAt)}</div>
                </div>
              ))}
            </div>
          )}
          <div className="notice-cards">
            {items.map((n, i) => !n.isPinned && (
              <div key={n.id} className={`notice-card ${i >= mobileLimit ? "mobile-hidden" : ""}`} {...open(n)}>
                <span className="notice-cat">{n.category ?? t.general}</span>
                <div className="notice-card-title">{n.title}</div>
                {n.content && <p className="notice-card-text">{n.content}</p>}
                <div className="notice-card-meta">{n.author ?? churchName} · {formatDate(n.publishedAt ?? n.createdAt)}</div>
              </div>
            ))}
          </div>
          {(items.length > mobileLimit || hasMore) && (
            <button
              type="button"
              className="btn btn-secondary notice-more"
              onClick={() => {
                setMobileLimit((l) => l + MOBILE_CARDS);
                if (items.length <= mobileLimit + MOBILE_CARDS) void loadMore();
              }}
            >
              {t.more}
            </button>
          )}
        </>
      ) : design === "list" ? (
        <div className="notice-lines">
          {items.map((n) => (
            <div key={n.id} className="notice-line" {...open(n)}>
              <div className="notice-line-title">
                {n.isPinned && <span className="notice-line-pin">{t.notice}</span>}
                {n.title}
              </div>
              <div className="notice-line-date">{formatDate(n.publishedAt ?? n.createdAt)}</div>
              <div className="notice-line-meta">{n.category ?? t.general} · {n.author ?? churchName}</div>
            </div>
          ))}
        </div>
      ) : (
        <div className="notice-list">
          <div className="notice-row head">
            <div style={{ textAlign: "center" }}>{t.colNo}</div>
            <div className="notice-col-cat">{t.colCat}</div>
            <div style={{ textAlign: "center" }}>{t.colTitle}</div>
            <div>{t.colAuthor}</div>
            <div style={{ textAlign: "right" }}>{t.colDate}</div>
          </div>
          {items.map((n) => (
            <div
              key={n.id}
              className="notice-row clickable"
              role="button"
              tabIndex={0}
              onClick={() => setActive(n)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setActive(n); }
              }}
            >
              {/* 전역 id 대신 교회별 게시판 순번(seqNo) 표시. 고정글은 📌 */}
              <div className="notice-num">{n.isPinned ? "📌" : n.seqNo ?? n.id}</div>
              <div className="notice-col-cat"><span className="notice-cat">{n.category ?? t.general}</span></div>
              <div className="notice-title">{n.title}</div>
              <div className="notice-author">{n.author ?? churchName}</div>
              <div className="notice-date">{formatDate(n.publishedAt ?? n.createdAt)}</div>
            </div>
          ))}
        </div>
      )}

      {/* 무한스크롤 감지 지점 */}
      {hasMore && <div ref={sentinelRef} aria-hidden="true" style={{ height: 1 }} />}

      {loading && !switching && (
        <div style={{ textAlign: "center", color: "var(--muted)", padding: 24, fontSize: 13 }}>
          {t.loading}
        </div>
      )}

      {active && (
        <div
          className="notice-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={active.title}
          onClick={() => setActive(null)}
        >
          <div className="notice-modal" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="notice-modal-close"
              aria-label={t.close}
              onClick={() => setActive(null)}
            >
              ×
            </button>
            <div className="notice-modal-body">
              <div className="notice-modal-head">
                {active.isPinned && <span className="notice-modal-pin">📌 {t.pinned}</span>}
                <span className="notice-modal-cat">{active.category ?? t.general}</span>
              </div>
              <h3 className="notice-modal-title">{active.title}</h3>
              <div className="notice-modal-meta">
                <span>{active.author ?? churchName}</span>
                <span className="dot" />
                <span>{formatDate(active.publishedAt ?? active.createdAt)}</span>
              </div>
              {active.content ? (
                <div className="notice-modal-content"><LinkedText text={active.content} /></div>
              ) : (
                !active.imageUrls?.length && !active.attachments?.length && (
                  <div className="notice-modal-content empty">{t.noContent}</div>
                )
              )}
              {active.imageUrls?.length > 0 && (
                <div className="notice-modal-images" style={{ display: "flex", flexDirection: "column", gap: 12, marginTop: 16 }}>
                  {active.imageUrls.map((url) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img key={url} src={url} alt="" style={{ width: "100%", borderRadius: 8 }} />
                  ))}
                </div>
              )}
              {active.attachments?.length > 0 && (
                <div className="notice-modal-files" style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 16 }}>
                  {active.attachments.map((a) => (
                    <a
                      key={a.url}
                      href={a.url}
                      download={a.name}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 12px", border: "1px solid var(--line, #e5e7eb)", borderRadius: 8, textDecoration: "none", color: "inherit" }}
                    >
                      <span aria-hidden style={{ flexShrink: 0 }}>📎</span>
                      <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: 14 }}>{a.name}</span>
                      <span style={{ flexShrink: 0, fontSize: 12, color: "var(--muted, #6b7280)" }}>{formatBytes(a.size)}</span>
                    </a>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
