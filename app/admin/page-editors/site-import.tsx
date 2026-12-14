"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ApiError,
  onchurchSiteImport,
  type SiteBoardType,
  type SiteImportInfoField,
  type SiteImportJob,
  type SiteImportPost,
} from "@/lib/api-client";

// 기존 홈페이지 주소를 넣으면 서버가 교회 정보·설교·교회소식·사진을 뽑는다(추출).
// 뽑은 목록을 확인하고 고른 것만 온교회에 넣는다(적용). 둘 다 서버 작업이라 화면을 닫아도 이어진다.

const POLL_MS = 3000;
const TYPE_LABEL: Record<SiteBoardType, string> = { sermon: "설교", notice: "교회소식", gallery: "사진" };
const TYPES: SiteBoardType[] = ["sermon", "notice", "gallery"];
const INFO_LABEL: Record<SiteImportInfoField, string> = {
  banners: "홈 배너 사진",
  tagline: "교회 표어",
  address: "주소",
  phone: "전화",
  email: "이메일",
  pastor: "담임목사",
  worships: "예배 시간",
  vision: "비전",
  history: "연혁",
  staff: "섬기는 사람들",
  directions: "교통편·주차",
};

function errorText(e: unknown, fallback: string): string {
  return e instanceof ApiError || e instanceof Error ? e.message || fallback : fallback;
}

function running(job: SiteImportJob | null): boolean {
  return job?.status === "extracting" || job?.status === "applying";
}

export function SiteImportEditor() {
  const [job, setJob] = useState<SiteImportJob | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [refresh, setRefresh] = useState(0);
  // 결과가 있어도 새 주소로 다시 가져오려고 입력 화면을 연 상태
  const [restart, setRestart] = useState(false);

  useEffect(() => {
    let cancelled = false;
    onchurchSiteImport
      .latest()
      .then((r) => {
        if (cancelled) return;
        setJob(r.job);
        setLoadError("");
      })
      .catch((e) => !cancelled && setLoadError(errorText(e, "불러오지 못했어요. 잠시 후 다시 시도해 주세요.")))
      .finally(() => !cancelled && setLoaded(true));
    return () => {
      cancelled = true;
    };
  }, [refresh]);

  // 가져오는 중·적용하는 중이면 진행 상황을 다시 받는다.
  useEffect(() => {
    if (!running(job)) return;
    const timer = window.setTimeout(() => setRefresh((r) => r + 1), POLL_MS);
    return () => window.clearTimeout(timer);
  }, [job]);

  const showForm = !job || job.status === "failed" || restart;

  return (
    <section className="admin-section site-import-section" data-clarity-mask="true">
      <div className="admin-section-head">
        <h2>기존 홈페이지 가져오기</h2>
        <p>지금 쓰는 홈페이지 주소를 넣으면 교회 정보·설교·교회소식·사진을 찾아 드려요. 확인하고 고른 것만 온교회에 넣어요.</p>
      </div>
      <div className="admin-section-body">
        <div className="simp">
          {!loaded && <p className="simp-muted">불러오는 중…</p>}
          {loaded && loadError && <p className="phone-msg phone-msg-error">{loadError}</p>}
          {loaded && !loadError && (
            <>
              {showForm && (
                <StartForm
                  initialUrl={job?.sourceUrl ?? ""}
                  error={job?.status === "failed" && !restart ? job.error : null}
                  onStarted={(next) => {
                    setJob(next);
                    setRestart(false);
                  }}
                  onCancel={job && job.status !== "failed" ? () => setRestart(false) : undefined}
                />
              )}
              {!showForm && job && running(job) && (
                <div className="simp-progress" role="status">
                  <span className="wppt-spinner" aria-hidden="true" />
                  <div>
                    <strong>{job.status === "extracting" ? "홈페이지 내용을 가져오는 중이에요" : "고른 내용을 온교회에 넣는 중이에요"}</strong>
                    <span>{job.progress ?? "준비 중"}</span>
                    <span className="simp-muted">화면을 닫아도 계속돼요. 남은 시간은 글 수를 확인한 뒤부터 보여요.</span>
                    <span className="simp-muted">{job.sourceUrl}</span>
                  </div>
                </div>
              )}
              {!showForm && job && (job.status === "extracted" || job.status === "applied") && job.result && (
                <Review key={`${job.id}-${job.importedPostIds.length}`} job={job} onChanged={setJob} onRestart={() => setRestart(true)} />
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}

function StartForm({
  initialUrl,
  error,
  onStarted,
  onCancel,
}: {
  initialUrl: string;
  error: string | null;
  onStarted: (job: SiteImportJob) => void;
  onCancel?: () => void;
}) {
  const [url, setUrl] = useState(initialUrl);
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  async function submit() {
    if (busy) return;
    // 버튼을 막아 두면 눌러도 반응이 없어 보이므로, 누르면 빠진 것을 알려 준다.
    if (!url.trim()) {
      setMessage("기존 홈페이지 주소를 넣어 주세요.");
      return;
    }
    if (!agree) {
      setMessage("‘우리 교회 홈페이지가 맞아요’에 체크해 주세요.");
      return;
    }
    setBusy(true);
    setMessage("");
    try {
      onStarted(await onchurchSiteImport.start(url.trim()));
    } catch (err) {
      setMessage(errorText(err, "시작하지 못했어요. 잠시 후 다시 시도해 주세요."));
    } finally {
      setBusy(false);
    }
  }

  return (
    // 관리자 화면 전체가 <form>(저장) 안에 있어 여기서 <form> 을 쓰면 바깥 저장까지 실행된다. 그래서 div + 버튼으로 둔다.
    <div className="simp-start">
      {error && <p className="phone-msg phone-msg-error">{error}</p>}
      <div className="form-row">
        <label htmlFor="simp-url">기존 홈페이지 주소</label>
        <input
          id="simp-url"
          type="text"
          inputMode="url"
          autoComplete="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          onKeyDown={(e) => {
            // 엔터가 바깥 저장 폼을 제출하지 않도록 막고, 대신 가져오기를 시작한다.
            if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
            e.preventDefault();
            void submit();
          }}
          placeholder="www.mychurch.or.kr"
          maxLength={300}
        />
      </div>
      <label className="simp-check">
        <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
        <span>우리 교회 홈페이지가 맞고, 내용을 옮길 권한이 있어요.</span>
      </label>
      <ul className="simp-notes">
        <li>교회 소개·예배 시간·오시는 길 페이지와 설교·교회소식·사진 게시판을 찾아, 게시판 글을 처음부터 끝까지 모두 가져와요(한 번에 3,000개까지).</li>
        <li>글 수에 따라 몇 분에서 30분 넘게 걸릴 수 있어요. 시작하면 남은 시간을 보여 드려요.</li>
        <li>가져온 내용은 바로 넣지 않아요. 목록을 확인하고 고른 것만 넣어요.</li>
        <li>네이버 카페처럼 로그인해야 보이는 곳은 가져올 수 없어요. 하루 5번까지 할 수 있어요.</li>
      </ul>
      {message && <p className="phone-msg phone-msg-error">{message}</p>}
      <div className="simp-actions">
        {onCancel && (
          <button type="button" className="btn btn-secondary" onClick={onCancel}>
            취소
          </button>
        )}
        <button type="button" className="btn btn-primary" onClick={() => void submit()} disabled={busy}>
          {busy ? "시작하는 중…" : "내용 가져오기"}
        </button>
      </div>
    </div>
  );
}

function Review({ job, onChanged, onRestart }: { job: SiteImportJob; onChanged: (job: SiteImportJob) => void; onRestart: () => void }) {
  const result = job.result!;
  const info = result.info;
  const imported = useMemo(() => new Set(job.importedPostIds), [job.importedPostIds]);

  const visions = info.visions ?? [];
  const histories = info.histories ?? [];
  const staffs = info.staffs ?? [];
  const transportations = info.transportations ?? [];
  const banners = info.banners ?? [];
  const available: Record<SiteImportInfoField, boolean> = {
    banners: banners.length > 0,
    tagline: !!info.tagline,
    address: !!info.address,
    phone: !!info.phone,
    email: !!info.email,
    pastor: !!info.pastorName,
    worships: info.worships.length > 0,
    vision: visions.length > 0,
    history: histories.length > 0,
    staff: staffs.length > 0,
    directions: transportations.length > 0,
  };
  const infoFields = (Object.keys(INFO_LABEL) as SiteImportInfoField[]).filter((f) => available[f]);
  const firstApply = job.status === "extracted" && !job.applied;

  // 처음엔 찾은 정보와 아직 안 옮긴 글을 모두 고른 상태로 둔다. 적용한 뒤에는 비워 둔다.
  const [infoPicked, setInfoPicked] = useState<Set<SiteImportInfoField>>(() => new Set(firstApply ? infoFields : []));
  const [postPicked, setPostPicked] = useState<Set<string>>(
    () => new Set(firstApply ? result.posts.filter((p) => !imported.has(p.id)).map((p) => p.id) : []),
  );
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const toggleInfo = (f: SiteImportInfoField) =>
    setInfoPicked((prev) => {
      const next = new Set(prev);
      if (next.has(f)) next.delete(f);
      else next.add(f);
      return next;
    });
  const togglePosts = (ids: string[], on: boolean) =>
    setPostPicked((prev) => {
      const next = new Set(prev);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });

  const total = infoPicked.size + postPicked.size;

  async function apply() {
    if (total === 0 || busy) return;
    setBusy(true);
    setMessage("");
    try {
      onChanged(await onchurchSiteImport.apply(job.id, { info: [...infoPicked], postIds: [...postPicked] }));
    } catch (e) {
      setMessage(errorText(e, "적용하지 못했어요. 잠시 후 다시 시도해 주세요."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="simp-review">
      <div className="simp-source">
        <span>
          <strong>{info.name ?? "기존 홈페이지"}</strong> · {result.sourceUrl}
        </span>
        <button type="button" className="btn btn-secondary simp-btn-sm" onClick={onRestart}>
          새로 가져오기
        </button>
      </div>

      {job.status === "applied" && job.applied && <AppliedSummary applied={job.applied} />}
      {job.error && <p className="phone-msg phone-msg-error">{job.error}</p>}
      {result.warnings.length > 0 && (
        <ul className="simp-warnings">
          {result.warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}

      <div className="simp-group">
        <div className="simp-group-head">
          <h3>교회 기본 정보</h3>
          <span className="simp-muted">주소·전화·이메일·표어·담임목사는 지금 정보를 바꾸고, 나머지는 기존 목록 뒤에 더해요.</span>
        </div>
        {infoFields.length === 0 ? (
          <p className="wppt-empty">교회 기본 정보를 찾지 못했어요.</p>
        ) : (
          <ul className="simp-list">
            {infoFields.map((f) => (
              <li key={f}>
                <label className="simp-item">
                  <input type="checkbox" checked={infoPicked.has(f)} onChange={() => toggleInfo(f)} />
                  <span className="simp-item-label">{INFO_LABEL[f]}</span>
                  <span className="simp-item-value">
                    {f === "banners" && (
                      <span className="simp-banners">
                        {banners.map((src) => (
                          // eslint-disable-next-line @next/next/no-img-element -- 다른 사이트 사진 미리보기
                          <img key={src} src={src} alt="" loading="lazy" referrerPolicy="no-referrer" />
                        ))}
                      </span>
                    )}
                    {f === "tagline" && info.tagline}
                    {f === "vision" && <ListValue items={visions.map((v) => v.title)} />}
                    {f === "history" && <ListValue items={histories.map((h) => `${h.year} · ${h.title}`)} />}
                    {f === "staff" && <ListValue items={staffs.map((s) => (s.role ? `${s.name} ${s.role}` : s.name))} />}
                    {f === "directions" && <ListValue items={transportations.map((t) => `${t.tag} · ${t.title}`)} />}
                    {f === "address" && info.address}
                    {f === "phone" && info.phone}
                    {f === "email" && info.email}
                    {f === "pastor" && (
                      <>
                        {info.pastorName} 목사
                        {info.pastorGreeting && <span className="simp-preview">인사말: {info.pastorGreeting.slice(0, 120)}…</span>}
                      </>
                    )}
                    {f === "worships" && (
                      <span className="simp-worships">
                        {info.worships.map((w) => (
                          <span key={`${w.name}-${w.time}`}>
                            {w.name} · {w.time}
                            {w.place ? ` · ${w.place}` : ""}
                          </span>
                        ))}
                      </span>
                    )}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        )}
      </div>

      {TYPES.map((type) => {
        const posts = result.posts.filter((p) => p.type === type);
        if (posts.length === 0) return null;
        const selectable = posts.filter((p) => !imported.has(p.id)).map((p) => p.id);
        const allOn = selectable.length > 0 && selectable.every((id) => postPicked.has(id));
        const boards = [...new Set(posts.map((p) => p.board))].join(" · ");
        return (
          <div className="simp-group" key={type}>
            <div className="simp-group-head">
              <h3>
                {TYPE_LABEL[type]} <span className="simp-count">{posts.length}개</span>
              </h3>
              <span className="simp-muted">{boards} 게시판</span>
              {selectable.length > 0 && (
                <button type="button" className="simp-link" onClick={() => togglePosts(selectable, !allOn)}>
                  {allOn ? "모두 빼기" : "모두 고르기"}
                </button>
              )}
            </div>
            <ul className="simp-list">
              {posts.map((p) => (
                <PostRow key={p.id} post={p} done={imported.has(p.id)} picked={postPicked.has(p.id)} onToggle={(on) => togglePosts([p.id], on)} />
              ))}
            </ul>
          </div>
        );
      })}

      {message && <p className="phone-msg phone-msg-error">{message}</p>}
      <div className="simp-apply">
        <span>{total > 0 ? `${total}개 골랐어요` : "옮길 내용을 골라 주세요"}</span>
        <button type="button" className="btn btn-primary" onClick={apply} disabled={total === 0 || busy}>
          {busy ? "시작하는 중…" : "온교회에 적용하기"}
        </button>
      </div>
    </div>
  );
}

// 여러 줄 항목(비전·연혁 등)은 6줄까지 보여 주고 나머지는 개수로
function ListValue({ items }: { items: string[] }) {
  return (
    <span className="simp-worships">
      {items.slice(0, 6).map((t, i) => (
        <span key={`${i}-${t}`}>{t}</span>
      ))}
      {items.length > 6 && <span className="simp-muted">외 {items.length - 6}개</span>}
    </span>
  );
}

function PostRow({ post, done, picked, onToggle }: { post: SiteImportPost; done: boolean; picked: boolean; onToggle: (on: boolean) => void }) {
  return (
    <li>
      <label className={`simp-item ${done ? "done" : ""}`}>
        <input type="checkbox" checked={!done && picked} disabled={done} onChange={(e) => onToggle(e.target.checked)} />
        <span className="simp-post">
          <span className="simp-post-title">
            {post.title}
            {done && <span className="simp-badge done">이미 옮김</span>}
            {post.videoUrl && <span className="simp-badge">영상</span>}
            {post.images.length > 0 && <span className="simp-badge">사진 {post.images.length}장</span>}
          </span>
          <span className="simp-post-meta">
            {post.date ?? "날짜 없음"}
            {post.text && <> · {post.text.replace(/\s+/g, " ").slice(0, 70)}</>}
          </span>
        </span>
        <a className="simp-link" href={post.url} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}>
          원문
        </a>
      </label>
    </li>
  );
}

function AppliedSummary({ applied }: { applied: NonNullable<SiteImportJob["applied"]> }) {
  const parts = [
    applied.info.length > 0 ? `${applied.info.map((f) => INFO_LABEL[f]).join("·")} 바꿈` : null,
    applied.sermons > 0 ? `설교 ${applied.sermons}개` : null,
    applied.notices > 0 ? `교회소식 ${applied.notices}개` : null,
    applied.galleries > 0 ? `사진 글 ${applied.galleries}개` : null,
  ].filter(Boolean);
  return (
    <div className="phone-msg phone-msg-success simp-applied">
      <strong>{parts.length > 0 ? `적용했어요: ${parts.join(", ")}` : "새로 넣은 내용은 없어요"}</strong>
      {parts.length > 0 && <span>내용이 들어간 페이지는 홈페이지 메뉴·홈 화면에 켜고 베스트 디자인으로 맞췄어요.</span>}
      {(applied.skipped > 0 || applied.failed > 0) && (
        <span>
          {applied.skipped > 0 && `이미 옮겼거나 사진을 못 가져온 글 ${applied.skipped}개는 건너뛰었어요. `}
          {applied.failed > 0 && `${applied.failed}개는 넣지 못했어요.`}
        </span>
      )}
      {applied.errors.length > 0 && (
        <ul>
          {applied.errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
      <button type="button" className="simp-link" onClick={() => window.location.reload()}>
        관리자 화면 새로 고침해서 확인하기
      </button>
    </div>
  );
}
