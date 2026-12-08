"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons";
import { ApiError, onchurchWorshipPpt, type WorshipMaterialCatalog, type WorshipOrderItem, type WorshipPptUsage } from "@/lib/api-client";
import { isValidRange, rangeLabel, type BibleRange } from "@/lib/bible-text";
import { clearMaterialFiles, deletePptHistory, loadMaterialFiles, loadPptHistory, MAX_HISTORY, saveMaterialFiles, savePptHistory, type WorshipPptHistory } from "@/lib/worship-material-store";
import { addMaterials, bibleRanges, EMPTY_MATERIALS, findContent, isMaterialFile, readingNumber, slideCount, type Materials, type VerseEntry, type VerseLookup } from "@/lib/worship-materials";
import { blankWorshipSlide, buildWorshipDeck, downloadFile, exportWorshipDeck, type WorshipDeck } from "@/lib/worship-pptx";
import { WorshipSlideEditor } from "./worship-slide-editor";
import { DEFAULT_TEMPLATE_ID, SLIDE_H, SLIDE_W, worshipTemplates, type Decor, type WorshipTemplate } from "@/lib/worship-templates";

// 주보(PDF·사진)를 올리면 AI 가 예배 순서를 찾아 주고, 확인·수정한 뒤 PPT 로 내려받는 화면.

const BULLETIN_TYPES = ["application/pdf", "image/jpeg", "image/png", "image/webp"];
const ACCEPT = [...BULLETIN_TYPES, ".txt"].join(",");
const MAX_BYTES = 20 * 1024 * 1024;
// 서버가 한 번에 받는 성경 범위 수
const RANGE_BATCH = 10;

// include: 찾은 내용(악보·본문)을 PPT 에 넣을지, text: 직접 입력한 내용(있으면 자료 대신 쓴다)
type Row = { id: number; item: string; detail: string; leader: string; include: boolean; text: string };
type Service = { name: string; rows: Row[] };

type Props = {
  // 자료를 교회별로 나눠 저장하는 키(교회 주소)
  churchKey: string;
  churchName: string;
  logoUrl: string | null;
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
    <span className="worship-ppt-template-slides" aria-hidden="true">
      <svg viewBox={viewBox}>
        <rect width={SLIDE_W} height={SLIDE_H} fill={`#${cover.bg}`} />
        <DecorShapes decor={cover.decor} />
        <text x={titleX} y={3.9} textAnchor={anchor} fontSize={serviceName.length > 8 ? 0.85 : 1.2} fontWeight={700} fontFamily={family} fill={`#${cover.title}`}>{serviceName.length > 13 ? `${serviceName.slice(0, 12)}…` : serviceName}</text>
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

function PptHistory({ entries, loaded, error, onDelete, onCreate, canDelete }: {
  entries: WorshipPptHistory[];
  loaded: boolean;
  error: string;
  onDelete: (entry: WorshipPptHistory) => void;
  onCreate: () => void;
  canDelete: boolean;
}) {
  const [query, setQuery] = useState("");
  const search = query.trim().toLocaleLowerCase("ko-KR");
  const rows = entries.map((entry) => ({
    entry,
    date: new Date(entry.id).toLocaleString("ko-KR", { dateStyle: "medium", timeStyle: "short" }),
  }));
  const filtered = rows.filter(({ entry, date }) =>
    `${entry.fileName} ${entry.templateName} ${date}`.toLocaleLowerCase("ko-KR").includes(search),
  );
  return (
    <section className="worship-ppt-history" aria-labelledby="worship-ppt-history-title">
      <div className="worship-ppt-section-heading">
        <div>
          <h3 id="worship-ppt-history-title">만든 PPT</h3>
          <p className="form-hint">이 브라우저에 최근 {MAX_HISTORY}개까지 보관돼요.</p>
        </div>
        {entries.length > 0 && (
          <label className="worship-ppt-history-search">
            <Icon.search aria-hidden="true" />
            <input type="search" aria-label="만든 PPT 검색" placeholder="파일명, 날짜, 템플릿 검색" value={query} onChange={(e) => setQuery(e.target.value)} />
          </label>
        )}
      </div>
      {error && <p className="phone-msg phone-msg-error" role="alert">{error}</p>}
      {!loaded && <p className="worship-ppt-empty" role="status">만든 PPT를 불러오는 중…</p>}
      {loaded && !error && entries.length === 0 && (
        <div className="worship-ppt-empty">
          <Icon.clock aria-hidden="true" />
          <p>아직 만든 PPT가 없어요.</p>
          <button type="button" className="btn btn-secondary" onClick={onCreate}>PPT 만들기</button>
        </div>
      )}
      {entries.length > 0 && filtered.length === 0 && <p className="worship-ppt-empty" role="status">검색 결과가 없어요.</p>}
      {filtered.length > 0 && (
        <ul>
          {filtered.map(({ entry, date }) => (
            <li key={entry.id}>
              <div className="worship-ppt-history-info">
                <strong>{entry.fileName}</strong>
                <small><time dateTime={new Date(entry.id).toISOString()}>{date}</time> · {entry.templateName} · {entry.slides}장</small>
              </div>
              <div className="worship-ppt-history-actions">
                <button type="button" className="btn btn-secondary" aria-label={`${entry.fileName} 다시 내려받기`} onClick={() => downloadFile(entry.file, entry.fileName)}>
                  <Icon.download aria-hidden="true" /> 다시 받기
                </button>
                <button type="button" className="worship-ppt-clear" disabled={!canDelete} aria-label={`${entry.fileName} 삭제`} onClick={() => onDelete(entry)}>삭제</button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function WorshipPptEditor({ churchKey, churchName, logoUrl, colors }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const nextId = useRef(1);
  const focusRow = useRef<number | null>(null);
  const focusResult = useRef(false);
  const [view, setView] = useState<"editor" | "history">("editor");
  const [exportedName, setExportedName] = useState("");
  const [busy, setBusy] = useState<"loading" | "reading" | "building" | "making" | null>(null);
  // 만든 슬라이드(편집 중). edited 면 순서에서 다시 만들 때 확인한다.
  const [deck, setDeck] = useState<WorshipDeck | null>(null);
  const [deckEdited, setDeckEdited] = useState(false);
  const [slideMode, setSlideMode] = useState(false);
  const [error, setError] = useState("");
  const [fileName, setFileName] = useState("");
  const [usage, setUsage] = useState<WorshipPptUsage | null>(null);
  const [usageRevision, setUsageRevision] = useState(0);
  // 소유자가 테스트 계정인 교회만 성경 본문을 자동으로 조회할 수 있다.
  const canLoadBible = usage?.limit === null;
  useEffect(() => {
    let cancelled = false;
    onchurchWorshipPpt.usage()
      .then((result) => { if (!cancelled) setUsage(result); })
      .catch(() => { if (!cancelled) setUsage(null); });
    return () => { cancelled = true; };
  }, [churchKey, usageRevision]);
  const [serviceDate, setServiceDate] = useState("");
  const [services, setServices] = useState<Service[]>([]);
  const [active, setActive] = useState(0);
  const service = services[active];
  const [materials, setMaterials] = useState<Materials>(EMPTY_MATERIALS);
  const [ready, setReady] = useState(false);
  const [notice, setNotice] = useState("");
  const [templateId, setTemplateId] = useState(DEFAULT_TEMPLATE_ID);
  const templates = worshipTemplates(colors);
  const template = templates.find((t) => t.id === templateId) ?? templates[0];

  // 이 브라우저에 저장해 둔 자료를 불러온다. 저장소를 못 쓰는 환경이면 빈 상태로 시작한다.
  useEffect(() => {
    let cancelled = false;
    loadMaterialFiles(churchKey)
      .then((files) => addMaterials(EMPTY_MATERIALS, files))
      .then((res) => { if (!cancelled) setMaterials(res.materials); })
      .catch(() => { if (!cancelled) setNotice("저장한 자료를 불러오지 못했어요. 자료 파일을 다시 올려 주세요."); })
      .finally(() => {
        if (cancelled) return;
        setTemplateId(readTemplateId(churchKey) ?? DEFAULT_TEMPLATE_ID);
        setReady(true);
      });
    return () => { cancelled = true; };
  }, [churchKey]);

  const [history, setHistory] = useState<WorshipPptHistory[]>([]);
  const [historyError, setHistoryError] = useState("");
  const [historyLoaded, setHistoryLoaded] = useState(false);
  useEffect(() => {
    let cancelled = false;
    loadPptHistory(churchKey)
      .then((list) => { if (!cancelled) setHistory(list); })
      .catch(() => { if (!cancelled) setHistoryError("전에 만든 PPT를 불러오지 못했어요."); })
      .finally(() => { if (!cancelled) setHistoryLoaded(true); });
    return () => { cancelled = true; };
  }, [churchKey]);

  // 주보에서 찾은(또는 고친) 장절의 본문을 서버에서 불러온다. 입력 중에는 잠깐 기다린다.
  const [verses, setVerses] = useState<VerseLookup>(new Map());
  const waiting = new Map<string, BibleRange>();
  for (const row of canLoadBible ? service?.rows ?? [] : []) {
    for (const range of bibleRanges(row)) {
      if (isValidRange(range) && !verses.has(rangeLabel(range))) waiting.set(rangeLabel(range), range);
    }
  }
  const waitingKey = JSON.stringify([...waiting].slice(0, RANGE_BATCH));
  useEffect(() => {
    const batch = JSON.parse(waitingKey) as [string, BibleRange][];
    if (batch.length === 0) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      let found: [string, VerseEntry][];
      try {
        const { version, results } = await onchurchWorshipPpt.findVerses(batch.map(([, range]) => range));
        found = batch.map(([label], i) => [label, version && results[i] ? { version, ...results[i] } : { error: "등록된 성경 본문이 없어요" }]);
      } catch (e) {
        const message = e instanceof ApiError ? e.message : "본문을 불러오지 못했어요";
        found = batch.map(([label]) => [label, { error: message }]);
      }
      if (!cancelled) setVerses((current) => new Map([...current, ...found]));
    }, 600);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [waitingKey]);
  const verseFailed = [...verses.values()].some((v) => "error" in v);

  const [catalogResult, setCatalogResult] = useState<{ churchKey: string; catalog: WorshipMaterialCatalog | null }>();
  const [catalogAttempt, setCatalogAttempt] = useState(0);
  const hasService = Boolean(service);
  useEffect(() => {
    if (!hasService) return;
    let cancelled = false;
    onchurchWorshipPpt.materials()
      .then((catalog) => { if (!cancelled) setCatalogResult({ churchKey, catalog }); })
      .catch(() => { if (!cancelled) setCatalogResult({ churchKey, catalog: null }); });
    return () => { cancelled = true; };
  }, [hasService, churchKey, catalogAttempt]);
  const currentCatalog = catalogResult?.churchKey === churchKey ? catalogResult : undefined;
  const catalog = currentCatalog?.catalog ?? null;
  const readingNumbers = catalog?.readings.map(({ number }) => number) ?? [];

  // 자료는 이 브라우저에만 저장하고, 주보 한 개만 서버(GPT)로 보낸다.
  async function onFiles(files: File[]) {
    if (files.length === 0) return;
    setError("");
    setNotice("");
    const materialFiles = files.filter(isMaterialFile);
    const bulletins = files.filter((f) => !isMaterialFile(f));
    if (materialFiles.length > 0) {
      setBusy("loading");
      try {
        const res = await addMaterials(materials, materialFiles);
        setMaterials(res.materials);
        const messages: string[] = [];
        if (res.ignored.length > 0) messages.push(`알아볼 수 없어 뺀 파일: ${res.ignored.slice(0, 5).join(", ")}${res.ignored.length > 5 ? ` 외 ${res.ignored.length - 5}개` : ""}`);
        if (res.groups.size > 0) {
          try {
            await saveMaterialFiles(churchKey, res.groups);
          } catch {
            messages.push("이 브라우저에 자료를 저장하지 못했어요. 지금은 쓸 수 있지만 다음에는 다시 올려야 해요.");
          }
          if (bulletins.length === 0 && services.length === 0) messages.push("자료를 불러왔어요. 이제 주보를 올려 주세요.");
        }
        setNotice(messages.join(" "));
      } catch {
        setError("자료 파일을 읽지 못했어요. 파일을 확인해 주세요.");
        return;
      } finally {
        setBusy(null);
      }
    }
    if (bulletins.length > 1) {
      setError(`주보는 한 개만 올릴 수 있어요. 주보로 보이는 파일이 ${bulletins.length}개예요: ${bulletins.slice(0, 5).map((f) => f.name.normalize("NFC")).join(", ")}`);
      return;
    }
    await onFile(bulletins[0]);
  }

  function onTemplate(id: string) {
    setTemplateId(id);
    try {
      window.localStorage.setItem(templateKey(churchKey), id);
    } catch {
      // 저장하지 못해도 이번 PPT 에는 고른 템플릿을 쓴다.
    }
  }

  async function onClear() {
    if (!window.confirm("이 브라우저에 저장한 찬송가, 교독문, 사도신경 자료를 모두 지울까요?")) return;
    try {
      await clearMaterialFiles(churchKey);
      setMaterials(EMPTY_MATERIALS);
      setNotice("자료를 모두 지웠어요.");
    } catch {
      setError("자료를 지우지 못했어요. 잠시 후 다시 시도해 주세요.");
    }
  }

  function toRow(it: WorshipOrderItem): Row {
    return { id: nextId.current++, item: it.item, detail: it.detail ?? "", leader: it.leader ?? "", include: true, text: "" };
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    setError("");
    if (!BULLETIN_TYPES.includes(file.type)) {
      setError("주보는 PDF, JPG, PNG, WEBP 파일만 올릴 수 있어요.");
      return;
    }
    if (file.size > MAX_BYTES) {
      setError("20MB 이하 파일만 올릴 수 있어요.");
      return;
    }
    if (services.length > 0 && !window.confirm("지금 편집 중인 순서를 지우고 새 주보를 읽을까요?")) return;
    setBusy("reading");
    try {
      const res = await onchurchWorshipPpt.extract(file);
      if (res.services.length === 0) {
        setError("이 파일에서 예배 순서를 찾지 못했어요. 예배 순서가 있는 면을 선명하게 찍어 다시 올려 주세요.");
        return;
      }
      focusResult.current = true;
      setExportedName("");
      setFileName(file.name);
      setServiceDate(res.serviceDate ?? "");
      setServices(res.services.map((s) => ({ name: s.name, rows: s.items.map(toRow) })));
      setActive(0);
      setDeck(null);
      setSlideMode(false);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "주보를 읽지 못했어요. 잠시 후 다시 시도해 주세요.");
    } finally {
      setUsageRevision((revision) => revision + 1);
      setBusy(null);
    }
  }

  function updateService(patch: Partial<Service>) {
    setServices((list) => list.map((s, i) => (i === active ? { ...s, ...patch } : s)));
  }
  function updateRow(id: number, patch: Partial<Row>) {
    updateService({ rows: service.rows.map((r) => (r.id === id ? { ...r, ...patch } : r)) });
  }
  function moveRow(index: number, delta: number) {
    const rows = service.rows.slice();
    [rows[index], rows[index + delta]] = [rows[index + delta], rows[index]];
    updateService({ rows });
  }

  function addRow() {
    const row = toRow({ item: "", detail: null, leader: null });
    focusRow.current = row.id;
    updateService({ rows: [...service.rows, row] });
  }

  const contents = new Map((service?.rows ?? []).map((r) => [r.id, findContent(r, materials, verses, catalog, canLoadBible)]));
  const reviewRows = service?.rows.filter((row) => row.include && contents.get(row.id)?.notes.some((note) => !note.ok)) ?? [];
  const needsCatalog = service?.rows.some((row) =>
    row.item.trim() && row.include && contents.get(row.id)?.notes.some((note) => note.needsCatalog),
  );
  const items = (service?.rows ?? [])
    .filter((r) => r.item.trim())
    .map((r) => ({
      item: r.item.trim(),
      detail: r.detail.trim() || null,
      leader: r.leader.trim() || null,
      blocks: r.include ? contents.get(r.id)?.blocks ?? [] : [],
    }));
  const totalSlides = 1 + items.reduce((n, it) => n + 1 + slideCount(it.blocks), 0);
  const hasMaterials = materials.hymns.size > 0 || materials.readings.size > 0 || Boolean(materials.creed);
  let downloadLabel = `슬라이드 만들기 (${totalSlides}장)`;
  if (busy === "building") downloadLabel = "슬라이드 만드는 중…";
  else if (needsCatalog) downloadLabel = currentCatalog ? "기본 자료를 불러오지 못했어요" : "기본 자료 불러오는 중…";
  else if (waiting.size > 0) downloadLabel = "성경 본문 불러오는 중…";

  async function onBuild() {
    if (deck && deckEdited && !window.confirm("슬라이드에서 고친 내용이 지워지고 지금 예배 순서로 다시 만들어져요. 다시 만들까요?")) {
      setSlideMode(true);
      return;
    }
    setError("");
    setExportedName("");
    setBusy("building");
    try {
      setDeck(await buildWorshipDeck({ churchName, serviceName: service.name.trim() || "예배", serviceDate, items, template, logoUrl }));
      setDeckEdited(false);
      setSlideMode(true);
    } catch (e) {
      setError(e instanceof Error && e.message.endsWith("확인해 주세요.") ? e.message : "슬라이드를 만들지 못했어요. 잠시 후 다시 시도해 주세요.");
    } finally {
      setBusy(null);
    }
  }

  async function onDownload() {
    if (!deck) return;
    setError("");
    setHistoryError("");
    setExportedName("");
    setBusy("making");
    try {
      const { file, fileName: pptName } = await exportWorshipDeck(deck);
      downloadFile(file, pptName);
      setExportedName(pptName);
      // 마스터 사용 현황에 쓰는 횟수. 기록하지 못해도 PPT 는 그대로 쓸 수 있다.
      void onchurchWorshipPpt.recordCreated().catch(() => {});
      try {
        await savePptHistory(churchKey, { fileName: pptName, templateName: template.name, slides: deck.slides.length, file });
        setHistory(await loadPptHistory(churchKey));
      } catch {
        setHistoryError("PPT는 만들었지만 이 브라우저에 저장하지 못했어요. 내려받은 파일을 보관해 주세요.");
      }
    } catch (e) {
      setError(e instanceof Error && e.message.endsWith("확인해 주세요.") ? e.message : "PPT를 만들지 못했어요. 잠시 후 다시 시도해 주세요.");
    } finally {
      setBusy(null);
    }
  }

  async function onDeleteHistory(entry: WorshipPptHistory) {
    if (!window.confirm(`‘${entry.fileName}’을 만든 PPT 목록에서 지울까요? 이미 내려받은 파일은 지워지지 않아요.`)) return;
    setHistoryError("");
    try {
      await deletePptHistory(churchKey, entry.id);
      setHistory((list) => list.filter((h) => h.id !== entry.id));
    } catch {
      setHistoryError("PPT를 지우지 못했어요. 잠시 후 다시 시도해 주세요.");
    }
  }

  return (
    <section
      className="admin-section worship-ppt-section"
      // 주보 내용·자료 파일 이름이 화면 녹화(Microsoft Clarity)에 남지 않게 가린다.
      data-clarity-mask="true"
      // 관리자 화면 전체가 교회 정보 저장 폼이라, 입력칸에서 Enter 를 눌러도 저장되지 않게 막는다.
      onKeyDown={(e) => { if (e.key === "Enter" && e.target instanceof HTMLInputElement) e.preventDefault(); }}
    >
      <div className="admin-section-head">
        <h2>주보로 예배 PPT 만들기</h2>
        <p>이번 주 주보를 PDF나 사진으로 올리면 예배 순서를 읽어 PPT를 자동으로 만들어 드려요. 성경 본문도 자동으로 들어가요.</p>
      </div>
      <div className="admin-section-body">
        <div className="worship-ppt-views" role="group" aria-label="예배 PPT 화면">
          <button id="worship-ppt-views-start" type="button" aria-pressed={view === "editor"} onClick={() => setView("editor")}>PPT 만들기</button>
          <button type="button" aria-pressed={view === "history"} onClick={() => setView("history")}>
            <Icon.clock aria-hidden="true" /> 만든 PPT{history.length > 0 && <span>{history.length}</span>}
          </button>
        </div>
        <div className="worship-ppt-workspace" hidden={view !== "editor"}>
          <input
            ref={fileRef}
            type="file"
            multiple
            accept={ACCEPT}
            hidden
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              e.target.value = ""; // 같은 파일을 다시 골라도 동작하도록
              void onFiles(files);
            }}
          />
          <div className="worship-ppt-upload">
            <button type="button" className={`btn ${service ? "btn-secondary" : "btn-primary"}`} disabled={!ready || busy !== null} onClick={() => fileRef.current?.click()}>
              <Icon.image aria-hidden="true" />
              {busy === "loading" ? "자료를 읽는 중…" : busy === "reading" ? "주보를 읽는 중…" : service ? "다른 주보 올리기" : "주보 올리기"}
            </button>
            <div className="worship-ppt-upload-info">
              <p className="form-hint" aria-live="polite">
                {busy === "reading"
                  ? "최대 1분 정도 걸려요."
                  : `PDF · JPG · PNG · WEBP / 최대 20MB`}
              </p>
              {usage && (
                <p className="form-hint" aria-live="polite">
                  {usage.limit === null
                    ? usage.used === undefined
                      ? "테스트 교회 · 주보 분석 한도 없음"
                      : `이번 달 주보 분석 ${usage.used}회 사용 (테스트 교회 · 한도 없음)`
                    : `이번 달 주보 분석 ${usage.remaining}회 남음 (교회당 월 ${usage.limit}회)`}
                </p>
              )}
            </div>
          </div>
          {(notice || hasMaterials) && (
            <div className="worship-ppt-materials">
              {notice && <p className="form-hint" role="status">{notice}</p>}
              {hasMaterials && <button type="button" className="worship-ppt-clear" disabled={busy !== null} onClick={() => void onClear()}>저장한 자료 지우기</button>}
            </div>
          )}
          {error && <p className="phone-msg phone-msg-error" role="alert">{error}</p>}

          {service && deck && slideMode && (
            <>
              <WorshipSlideEditor
                deck={deck}
                onChange={(update) => {
                  setDeck((d) => (d ? update(d) : d));
                  setDeckEdited(true);
                }}
                onBack={() => setSlideMode(false)}
                newSlide={() => blankWorshipSlide(template)}
                download={
                  <button type="button" className="btn btn-primary" disabled={busy !== null} onClick={() => void onDownload()}>
                    <Icon.download aria-hidden="true" /> {busy === "making" ? "PPT 만드는 중…" : `PPT 내려받기 (${deck.slides.length}장)`}
                  </button>
                }
              />
              {exportedName && (
                <div className="worship-ppt-export-status">
                  <p className="form-hint" role="status">{exportedName} 다운로드를 시작했어요.</p>
                  {historyError && <p className="form-hint" role="alert">{historyError}</p>}
                  {!historyError && history.length > 0 && (
                    <button type="button" className="worship-ppt-clear" onClick={() => {
                      setView("history");
                      document.getElementById("worship-ppt-views-start")?.focus();
                    }}>만든 PPT 보기</button>
                  )}
                </div>
              )}
            </>
          )}
          {service && !(deck && slideMode) && (
            <section className="worship-ppt-result" aria-labelledby="worship-ppt-result-title">
              <div className="worship-ppt-section-heading">
                <div>
                  <h3 id="worship-ppt-result-title" tabIndex={-1} ref={(heading) => {
                    if (heading && focusResult.current && view === "editor") {
                      focusResult.current = false;
                      heading.focus();
                    }
                  }}>주보 분석 결과</h3>
                  <p className="worship-ppt-check">{fileName}</p>
                </div>
              </div>
              {services.length > 1 && (
                <div className="worship-ppt-tabs" role="group" aria-label="PPT로 만들 예배">
                  {services.map((s, i) => (
                    <button key={i} type="button" aria-pressed={i === active} onClick={() => { setActive(i); setDeck(null); }}>{s.name || `예배 ${i + 1}`}</button>
                  ))}
                </div>
              )}
              <div className="worship-ppt-meta">
                <label className="form-row">예배 이름
                  <input value={service.name} maxLength={40} onChange={(e) => updateService({ name: e.target.value })} />
                </label>
                <label className="form-row">예배 날짜
                  <input type="date" value={serviceDate} onChange={(e) => setServiceDate(e.target.value)} />
                </label>
              </div>
              <details className="worship-ppt-template-panel">
                <summary><span>템플릿</span><strong>{template.name}</strong><Icon.arrowDown aria-hidden="true" /></summary>
                <fieldset className="worship-ppt-templates" aria-label="PPT 템플릿">
                  {templates.map((t) => (
                    <label key={t.id} className="worship-ppt-template">
                      <input type="radio" name="worship-ppt-template" value={t.id} checked={t.id === template.id} onChange={() => onTemplate(t.id)} />
                      <TemplatePreview template={t} serviceName={service.name.trim() || "예배"} />
                      <span className="worship-ppt-template-name">{t.name}</span>
                      <span className="worship-ppt-template-hint">{t.hint}</span>
                    </label>
                  ))}
                </fieldset>
              </details>
              <div className="worship-ppt-section-heading worship-ppt-order-heading">
                <h3>예배 순서 <span>{service.rows.length}개</span></h3>
                {reviewRows.length > 0 && (
                  <button type="button" className="worship-ppt-review" onClick={() => document.getElementById(`worship-ppt-item-${reviewRows[0].id}`)?.focus()}>
                    확인 필요 {reviewRows.length}개
                  </button>
                )}
              </div>
              {service.rows.length === 0 && <p className="worship-ppt-empty">‘순서 추가’를 눌러 예배 순서를 입력해 주세요.</p>}
              <ol className="worship-ppt-rows">
                {service.rows.map((r, i) => {
                  const content = contents.get(r.id);
                  const warnings = content?.notes.filter((note) => !note.ok) ?? [];
                  const hasContent = Boolean(content?.blocks.length || content?.notes.some((note) => note.needsCatalog));
                  return (
                    <li key={r.id} className="worship-ppt-row" data-review={r.include && warnings.length > 0 ? true : undefined}>
                      <span className="worship-ppt-num" aria-hidden="true">{i + 1}</span>
                      <div className="worship-ppt-fields">
                        <label className="form-row">순서
                          <input
                            id={`worship-ppt-item-${r.id}`}
                            ref={(input) => {
                              if (input && focusRow.current === r.id) {
                                focusRow.current = null;
                                input.focus();
                              }
                            }}
                            aria-label={`${i + 1}번 순서`} placeholder="예: 찬송" maxLength={40} value={r.item}
                            aria-describedby={r.include && warnings.length ? `worship-ppt-warning-${r.id}` : undefined}
                            onChange={(e) => updateRow(r.id, { item: e.target.value })}
                          />
                        </label>
                        <label className="form-row">내용
                          <input aria-label={`${i + 1}번 내용`} placeholder="예: 21장" maxLength={120} value={r.detail} onChange={(e) => updateRow(r.id, { detail: e.target.value })} />
                        </label>
                        <label className="form-row">담당
                          <input aria-label={`${i + 1}번 맡은 사람`} placeholder="예: 다같이" maxLength={40} value={r.leader} onChange={(e) => updateRow(r.id, { leader: e.target.value })} />
                        </label>
                        <div className="worship-ppt-content">
                          {readingNumbers.length > 0 && /교독/.test(`${r.item} ${r.detail}`) && (
                            <select
                              aria-label={`${i + 1}번 순서 기본 교독문`}
                              value={readingNumbers.includes(readingNumber(r)) ? readingNumber(r) : ""}
                              onChange={(e) => updateRow(r.id, { item: "교독문", detail: `${e.target.value}번` })}
                            >
                              <option value="" disabled>기본 교독문 선택</option>
                              {readingNumbers.map((number) => <option key={number} value={number}>{number}번</option>)}
                            </select>
                          )}
                          {hasContent && (
                            <label><input type="checkbox" checked={r.include} onChange={(e) => updateRow(r.id, { include: e.target.checked })} /> 자료 포함</label>
                          )}
                          <details>
                            <summary>직접 입력{r.text.trim() ? " · 작성됨" : ""}</summary>
                            <textarea aria-label={`${i + 1}번 내용 직접 입력`} rows={4} value={r.text} placeholder="여기에 적으면 불러온 자료 대신 이 내용이 들어가요." onChange={(e) => updateRow(r.id, { text: e.target.value })} />
                          </details>
                          {r.include && warnings.length > 0 && (
                            <ul id={`worship-ppt-warning-${r.id}`} className="worship-ppt-warnings">
                              {warnings.map((note, k) => <li key={k}>{note.text}</li>)}
                            </ul>
                          )}
                        </div>
                      </div>
                      <div className="worship-ppt-actions">
                        <button type="button" disabled={i === 0} onClick={() => moveRow(i, -1)} aria-label={`${i + 1}번 위로`}>↑</button>
                        <button type="button" disabled={i === service.rows.length - 1} onClick={() => moveRow(i, 1)} aria-label={`${i + 1}번 아래로`}>↓</button>
                        <button type="button" onClick={() => updateService({ rows: service.rows.filter((x) => x.id !== r.id) })} aria-label={`${i + 1}번 삭제`}>×</button>
                      </div>
                    </li>
                  );
                })}
              </ol>
              {currentCatalog && !catalog && (
                <p className="form-hint" role="status">
                  기본 예배 자료를 불러오지 못했어요.
                  <button type="button" className="worship-ppt-clear" onClick={() => {
                    setCatalogResult(undefined);
                    setCatalogAttempt((attempt) => attempt + 1);
                  }}>다시 불러오기</button>
                </p>
              )}
              {verseFailed && (
                <p className="form-hint" role="status">
                  불러오지 못한 성경 본문이 있어요.
                  <button type="button" className="worship-ppt-clear" onClick={() => setVerses((current) => new Map([...current].filter(([, v]) => !("error" in v))))}>다시 불러오기</button>
                </p>
              )}
              <div className="worship-ppt-foot">
                <button type="button" className="btn btn-secondary" onClick={addRow}>+ 순서 추가</button>
                <button type="button" className="btn btn-primary" disabled={busy !== null || items.length === 0 || waiting.size > 0 || needsCatalog} onClick={() => void onBuild()}>
                  {downloadLabel}
                </button>
              </div>
            </section>
          )}
        </div>
        <div hidden={view !== "history"}>
          <PptHistory entries={history} loaded={historyLoaded} error={historyError} canDelete={busy !== "making"} onDelete={(entry) => void onDeleteHistory(entry)} onCreate={() => {
            setView("editor");
            document.getElementById("worship-ppt-views-start")?.focus();
          }} />
        </div>
      </div>
    </section>
  );
}
