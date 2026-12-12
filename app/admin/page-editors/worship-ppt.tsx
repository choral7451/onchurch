"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@/components/icons";
import { ApiError, onchurchWorshipPpt, type WorshipPptJob, type WorshipPptUsage } from "@/lib/api-client";
import { WorshipPptStudio } from "@/app/admin/page-editors/worship-ppt-studio";
import { DEFAULT_TEMPLATE_ID, SLIDE_H, SLIDE_W, worshipTemplates, type Decor, type WorshipTemplate } from "@/lib/worship-templates";

// 주보(PDF·사진)를 올리면 서버가 예배 순서를 읽고 PPT 까지 만든다. 화면을 닫아도 서버에서 계속 만들고, 끝나면 목록에서 받는다.

const BULLETIN_TYPES = ["application/pdf", "image/jpeg", "image/png", "image/webp"];
const MAX_BYTES = 20 * 1024 * 1024;
// 만드는 중인 PPT 가 있으면 이 간격으로 목록을 다시 받는다.
const POLL_MS = 4000;

type Props = {
  // 템플릿 선택을 교회별로 기억하는 키(교회 주소)
  churchKey: string;
  colors: { main: string; point: string };
};

// 고른 템플릿은 다음에도 쓰도록 이 브라우저에 기억한다.
const templateKey = (churchKey: string) => `onchurch-worship-template:${churchKey}`;

function readTemplateId(churchKey: string): string | null {
  try {
    return window.localStorage.getItem(templateKey(churchKey));
  } catch {
    return null;
  }
}

function DecorShapes({ decor }: { decor: Decor[] }) {
  return decor.map((d, i) => {
    const box = { x: d.x, y: d.y, width: d.w, height: d.h };
    return "fill" in d
      ? <rect key={i} {...box} fill={`#${d.fill}`} />
      : <rect key={i} {...box} fill="none" stroke={`#${d.line}`} strokeWidth={d.width / 72} />;
  });
}

// 표지와 본문 슬라이드를 나란히 보여 준다. 좌표는 PPT 와 같은 인치 단위다.
function TemplatePreview({ template, serviceName }: { template: WorshipTemplate; serviceName: string }) {
  const { cover, page, align, left, titleFont } = template;
  const titleX = align === "left" ? left : left + (SLIDE_W - left - 0.8) / 2;
  const anchor = align === "left" ? "start" : "middle";
  const family = titleFont === "바탕" ? "Batang, AppleMyungjo, 'Noto Serif KR', serif" : undefined;
  const viewBox = `0 0 ${SLIDE_W} ${SLIDE_H}`;
  return (
    <span className="wppt-template-slides" aria-hidden="true">
      <svg viewBox={viewBox}>
        <rect width={SLIDE_W} height={SLIDE_H} fill={`#${cover.bg}`} />
        <DecorShapes decor={cover.decor} />
        <text x={titleX} y={3.9} textAnchor={anchor} fontSize={1.2} fontWeight={700} fontFamily={family} fill={`#${cover.title}`}>{serviceName}</text>
      </svg>
      <svg viewBox={viewBox}>
        <rect width={SLIDE_W} height={SLIDE_H} fill={`#${page.bg}`} />
        <DecorShapes decor={page.decor} />
        <text x={0.8} y={1.5} fontSize={0.8} fontWeight={700} fontFamily={family} fill={`#${page.label}`}>교독문</text>
        <text x={0.8} y={3.5} fontSize={0.6} fontWeight={700} fill={`#${page.label}`}>인도자</text>
        <text x={3.4} y={3.5} fontSize={0.85} fill={`#${page.text}`}>여호와 우리 주여</text>
        <text x={0.8} y={5.3} fontSize={0.6} fontWeight={700} fill={`#${page.label}`}>회중</text>
        <text x={3.4} y={5.3} fontSize={0.85} fontWeight={700} fill={`#${page.text}`}>주의 이름이 온 땅에</text>
      </svg>
    </span>
  );
}

const STATUS_LABEL: Record<WorshipPptJob["status"], string> = {
  pending: "만들 차례를 기다리는 중…",
  processing: "주보를 읽고 PPT를 만드는 중…",
  done: "완성",
  failed: "만들지 못했어요",
};

function inProgress(job: WorshipPptJob): boolean {
  return job.status === "pending" || job.status === "processing";
}

// 서버가 준 5분짜리 주소로 내려받는다(파일 이름은 서버가 정한다).
function openDownload(url: string): void {
  const link = document.createElement("a");
  link.href = url;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

export function WorshipPptEditor({ churchKey, colors }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  // 이 화면에서 올린 작업. 화면을 열어 둔 채로 끝나면 바로 편집 화면으로 연다.
  const startedHere = useRef(new Set<number>());
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [usage, setUsage] = useState<WorshipPptUsage | null>(null);
  const [usageRevision, setUsageRevision] = useState(0);
  const [jobs, setJobs] = useState<WorshipPptJob[]>([]);
  const [jobsLoaded, setJobsLoaded] = useState(false);
  const [jobsError, setJobsError] = useState("");
  // 웹에서 열어 보고 고치는 PPT
  const [studio, setStudio] = useState<{ jobId: number; index: number } | null>(null);
  // 교회가 바뀌면 화면을 새로 만든다(key={slug}). 저장소를 못 쓰면 readTemplateId 가 null 을 돌려준다.
  const [templateId, setTemplateId] = useState(() => readTemplateId(churchKey) ?? DEFAULT_TEMPLATE_ID);
  const templates = worshipTemplates(colors);
  const template = templates.find((t) => t.id === templateId) ?? templates[0];

  useEffect(() => {
    let cancelled = false;
    onchurchWorshipPpt.usage()
      .then((result) => { if (!cancelled) setUsage(result); })
      .catch(() => { if (!cancelled) setUsage(null); });
    return () => { cancelled = true; };
  }, [churchKey, usageRevision]);

  // 목록을 다시 받을 때마다 올린다. 만드는 중인 PPT 가 있으면 POLL_MS 마다 올라간다.
  const [refresh, setRefresh] = useState(0);
  const jobsRef = useRef<WorshipPptJob[]>([]);
  useEffect(() => {
    let cancelled = false;
    onchurchWorshipPpt.listJobs()
      .then(({ items }) => {
        if (cancelled) return;
        // 이 화면에서 올린 PPT 가 방금 완성됐으면 바로 열어 보여 준다.
        for (const job of items) {
          const before = jobsRef.current.find((p) => p.id === job.id);
          if (job.status === "done" && (!before || inProgress(before)) && startedHere.current.delete(job.id)) {
            if (job.files[0]?.editable) setStudio((open) => open ?? { jobId: job.id, index: 0 });
            else void download(job, 0);
          }
        }
        jobsRef.current = items;
        setJobs(items);
        setJobsError("");
      })
      .catch(() => { if (!cancelled) setJobsError("만든 PPT 목록을 불러오지 못했어요."); })
      .finally(() => { if (!cancelled) setJobsLoaded(true); });
    return () => { cancelled = true; };
  }, [churchKey, refresh]);
  const working = jobs.some(inProgress);
  useEffect(() => {
    if (!working) return;
    const timer = window.setTimeout(() => setRefresh((r) => r + 1), POLL_MS);
    return () => window.clearTimeout(timer);
  }, [working, jobs]);

  function onTemplate(id: string) {
    setTemplateId(id);
    try {
      window.localStorage.setItem(templateKey(churchKey), id);
    } catch {
      // 저장하지 못해도 이번 PPT 에는 고른 템플릿을 쓴다.
    }
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    setError("");
    setNotice("");
    if (!BULLETIN_TYPES.includes(file.type)) {
      setError("주보는 PDF, JPG, PNG, WEBP 파일만 올릴 수 있어요.");
      return;
    }
    if (file.size > MAX_BYTES) {
      setError("20MB 이하 파일만 올릴 수 있어요.");
      return;
    }
    setUploading(true);
    try {
      const job = await onchurchWorshipPpt.createJob(file, { templateId: template.id, main: colors.main, point: colors.point });
      startedHere.current.add(job.id);
      jobsRef.current = [job, ...jobsRef.current.filter((j) => j.id !== job.id)];
      setJobs(jobsRef.current);
      setNotice("PPT를 만들고 있어요. 1~2분 걸려요. 다 되면 바로 열어 드려요. 이 화면을 닫아도 계속 만들어지고, 아래 목록에서 열 수 있어요.");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "주보를 올리지 못했어요. 잠시 후 다시 시도해 주세요.");
    } finally {
      setUploading(false);
      setUsageRevision((revision) => revision + 1);
    }
  }

  async function download(job: WorshipPptJob, index: number) {
    try {
      const { url } = await onchurchWorshipPpt.downloadUrl(job.id, index);
      openDownload(url);
    } catch (e) {
      setJobsError(e instanceof ApiError ? e.message : "PPT를 내려받지 못했어요. 잠시 후 다시 시도해 주세요.");
    }
  }

  async function onDelete(job: WorshipPptJob) {
    if (!window.confirm(`‘${job.files[0]?.name ?? job.bulletinName}’을 목록에서 지울까요? 이미 내려받은 파일은 지워지지 않아요.`)) return;
    setJobsError("");
    try {
      await onchurchWorshipPpt.deleteJob(job.id);
      jobsRef.current = jobsRef.current.filter((j) => j.id !== job.id);
      setJobs(jobsRef.current);
    } catch {
      setJobsError("PPT를 지우지 못했어요. 잠시 후 다시 시도해 주세요.");
    }
  }

  return (
    <section
      className="admin-section worship-ppt-section"
      // 주보 파일 이름이 화면 녹화(Microsoft Clarity)에 남지 않게 가린다.
      data-clarity-mask="true"
    >
      <div className="admin-section-head">
        <h2>주보로 예배 PPT 만들기</h2>
        <p>이번 주 주보를 PDF나 사진으로 올리면 예배 순서를 읽어 PPT를 바로 만들어 드려요. 찬송가 악보, 교독문, 사도신경도 자동으로 들어가요.</p>
      </div>
      <div className="admin-section-body">
        <div className="wppt">
          <input
            ref={fileRef}
            type="file"
            accept={BULLETIN_TYPES.join(",")}
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = ""; // 같은 파일을 다시 골라도 동작하도록
              void onFile(file);
            }}
          />

          <div className="wppt-step">
            <h3 className="wppt-step-title"><span aria-hidden="true">1</span>템플릿 고르기</h3>
            <fieldset className="wppt-templates" aria-label="PPT 템플릿">
              {templates.map((t) => (
                <label key={t.id} className="wppt-template">
                  <input type="radio" name="worship-ppt-template" value={t.id} checked={t.id === template.id} onChange={() => onTemplate(t.id)} />
                  <TemplatePreview template={t} serviceName="주일 예배" />
                  <span className="wppt-template-name">{t.name}</span>
                  <span className="wppt-template-hint">{t.hint}</span>
                </label>
              ))}
            </fieldset>
          </div>

          <div className="wppt-step">
            <h3 className="wppt-step-title"><span aria-hidden="true">2</span>주보 올리기</h3>
            <button
              type="button"
              className={`wppt-drop${dragging ? " is-dragging" : ""}`}
              disabled={uploading}
              onClick={() => fileRef.current?.click()}
              onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => { e.preventDefault(); setDragging(false); void onFile(e.dataTransfer.files[0]); }}
            >
              <Icon.image aria-hidden="true" />
              <strong>{uploading ? "주보를 올리는 중…" : "주보 파일을 끌어다 놓거나 눌러서 고르세요"}</strong>
              <span>PDF · JPG · PNG · WEBP, 최대 20MB · 1~2분이면 PPT가 완성돼요</span>
            </button>
            {usage && (
              <p className="wppt-usage" aria-live="polite">
                {usage.limit === null
                  ? usage.used === undefined
                    ? "테스트 교회 · 한도 없음"
                    : `이번 달 ${usage.used}회 사용 · 테스트 교회 한도 없음`
                  : `이번 달 ${usage.remaining}회 남음 · 교회당 월 ${usage.limit}회`}
              </p>
            )}
            {notice && <p className="wppt-notice" role="status">{notice}</p>}
            {error && <p className="phone-msg phone-msg-error" role="alert">{error}</p>}
          </div>

          <section className="wppt-list" aria-labelledby="worship-ppt-history-title">
            <div className="wppt-list-head">
              <h3 id="worship-ppt-history-title">만든 PPT</h3>
              <span>최근 30개 보관</span>
            </div>
            {jobsError && (
              <p className="phone-msg phone-msg-error" role="alert">
                {jobsError}{" "}
                <button type="button" className="wppt-link" onClick={() => setRefresh((r) => r + 1)}>다시 불러오기</button>
              </p>
            )}
            {!jobsLoaded && <p className="wppt-empty" role="status">만든 PPT를 불러오는 중…</p>}
            {jobsLoaded && !jobsError && jobs.length === 0 && <p className="wppt-empty">아직 만든 PPT가 없어요. 위에서 주보를 올려 주세요.</p>}
            {jobs.length > 0 && (
              <ul className="wppt-jobs">
                {jobs.map((job) => {
                  const date = new Date(job.createdAt);
                  const templateName = templates.find((t) => t.id === job.templateId)?.name ?? "";
                  return (
                    <li key={job.id} className="wppt-job">
                      <div className="wppt-job-head">
                        <span>
                          <time dateTime={date.toISOString()}>{date.toLocaleString("ko-KR", { dateStyle: "medium", timeStyle: "short" })}</time>
                          {templateName && ` · ${templateName}`}
                        </span>
                        {!inProgress(job) && (
                          <button type="button" className="wppt-link" aria-label={`${job.files[0]?.name ?? job.bulletinName} 삭제`} onClick={() => void onDelete(job)}>삭제</button>
                        )}
                      </div>
                      {job.status === "done" ? (
                        <ul className="wppt-files">
                          {job.files.map((f, i) => (
                            <li key={i} className="wppt-file">
                              <span className="wppt-file-icon" aria-hidden="true">P</span>
                              <span className="wppt-file-info">
                                <strong>{f.name.replace(/\.pptx$/, "")}</strong>
                                <small>{f.slides}장</small>
                              </span>
                              <span className="wppt-file-actions">
                                {f.editable && (
                                  <button type="button" className="btn btn-secondary" aria-label={`${f.name} 열어서 보기·고치기`} onClick={() => setStudio({ jobId: job.id, index: i })}>열기</button>
                                )}
                                <button type="button" className="wppt-icon-btn" aria-label={`${f.name} 내려받기`} title="내려받기" onClick={() => void download(job, i)}>
                                  <Icon.download aria-hidden="true" />
                                </button>
                              </span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <div className={`wppt-job-state${job.status === "failed" ? " is-failed" : ""}`}>
                          {inProgress(job) && <span className="wppt-spinner" aria-hidden="true" />}
                          <span>
                            <strong>{STATUS_LABEL[job.status]}</strong>
                            <small>{job.status === "failed" && job.error ? job.error : job.bulletinName}</small>
                          </span>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </div>
      {/* 화면 전체를 덮도록 body 에 띄운다. */}
      {studio && createPortal(
        <WorshipPptStudio
          key={`${studio.jobId}-${studio.index}`}
          jobId={studio.jobId}
          index={studio.index}
          onClose={() => setStudio(null)}
          onSaved={() => setRefresh((r) => r + 1)}
        />,
        document.body,
      )}
    </section>
  );
}
