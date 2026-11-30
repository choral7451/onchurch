"use client";

import { useEffect, useRef, useState } from "react";
import { ApiError, onchurchWorshipPpt, type WorshipOrderItem } from "@/lib/api-client";
import { isValidRange, rangeLabel, type BibleRange } from "@/lib/bible-text";
import { clearMaterialFiles, loadMaterialFiles, saveMaterialFiles } from "@/lib/worship-material-store";
import { addMaterials, bibleRanges, EMPTY_MATERIALS, findContent, isMaterialFile, slideCount, type Materials, type VerseEntry, type VerseLookup } from "@/lib/worship-materials";
import { downloadWorshipPptx } from "@/lib/worship-pptx";

// 주보(PDF·사진)를 올리면 AI 가 예배 순서를 찾아 주고, 확인·수정한 뒤 PPT 로 내려받는 화면.
// 시험 기능이라 테스트 교회에만 보인다(서버도 같은 조건으로 막는다).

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

export function WorshipPptEditor({ churchKey, churchName, logoUrl, colors }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const nextId = useRef(1);
  const [busy, setBusy] = useState<"loading" | "reading" | "making" | null>(null);
  const [error, setError] = useState("");
  const [fileName, setFileName] = useState("");
  const [remaining, setRemaining] = useState<number | null>(null);
  const [serviceDate, setServiceDate] = useState("");
  const [services, setServices] = useState<Service[]>([]);
  const [active, setActive] = useState(0);
  const service = services[active];
  const [materials, setMaterials] = useState<Materials>(EMPTY_MATERIALS);
  const [ready, setReady] = useState(false);
  const [notice, setNotice] = useState("");

  // 이 브라우저에 저장해 둔 자료를 불러온다. 저장소를 못 쓰는 환경이면 빈 상태로 시작한다.
  useEffect(() => {
    let cancelled = false;
    loadMaterialFiles(churchKey)
      .then((files) => addMaterials(EMPTY_MATERIALS, files))
      .then((res) => { if (!cancelled) setMaterials(res.materials); })
      .catch(() => { if (!cancelled) setNotice("저장한 자료를 불러오지 못했어요. 자료 파일을 다시 올려 주세요."); })
      .finally(() => { if (!cancelled) setReady(true); });
    return () => { cancelled = true; };
  }, [churchKey]);

  // 주보에서 찾은(또는 고친) 장절의 본문을 서버에서 불러온다. 입력 중에는 잠깐 기다린다.
  const [verses, setVerses] = useState<VerseLookup>(new Map());
  const waiting = new Map<string, BibleRange>();
  for (const row of service?.rows ?? []) {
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
      setRemaining(res.remaining);
      if (res.services.length === 0) {
        setError("이 파일에서 예배 순서를 찾지 못했어요. 예배 순서가 있는 면을 선명하게 찍어 다시 올려 주세요.");
        return;
      }
      setFileName(file.name);
      setServiceDate(res.serviceDate ?? "");
      setServices(res.services.map((s) => ({ name: s.name, rows: s.items.map(toRow) })));
      setActive(0);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "주보를 읽지 못했어요. 잠시 후 다시 시도해 주세요.");
    } finally {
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

  const contents = new Map((service?.rows ?? []).map((r) => [r.id, findContent(r, materials, verses)]));
  const items = (service?.rows ?? [])
    .filter((r) => r.item.trim())
    .map((r) => ({
      item: r.item.trim(),
      detail: r.detail.trim() || null,
      leader: r.leader.trim() || null,
      blocks: r.include ? contents.get(r.id)?.blocks ?? [] : [],
    }));
  const totalSlides = 1 + items.reduce((n, it) => n + 1 + slideCount(it.blocks), 0);
  const loaded = [
    materials.hymns.size > 0 && `찬송가 ${materials.hymns.size}곡`,
    materials.readings.size > 0 && `교독문 ${materials.readings.size}편`,
    materials.creed && "사도신경",
  ].filter(Boolean);

  async function onDownload() {
    setError("");
    setBusy("making");
    try {
      await downloadWorshipPptx({ churchName, serviceName: service.name.trim() || "예배", serviceDate, items, colors, logoUrl });
    } catch (e) {
      setError(e instanceof Error && e.message.endsWith("확인해 주세요.") ? e.message : "PPT를 만들지 못했어요. 잠시 후 다시 시도해 주세요.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <section
      className="admin-section"
      // 주보 내용·자료 파일 이름이 화면 녹화(Microsoft Clarity)에 남지 않게 가린다.
      data-clarity-mask="true"
      // 관리자 화면 전체가 교회 정보 저장 폼이라, 입력칸에서 Enter 를 눌러도 저장되지 않게 막는다.
      onKeyDown={(e) => { if (e.key === "Enter" && e.target instanceof HTMLInputElement) e.preventDefault(); }}
    >
      <div className="admin-section-head">
        <h2>주보로 예배 PPT 만들기</h2>
        <p>주보를 올리면 예배 순서를 찾고, 새찬송가 악보와 개역개정 성경 본문을 자동으로 넣어 PPT로 만들어요.</p>
      </div>
      <div className="admin-section-body">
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
            {busy === "loading" ? "자료를 읽는 중…" : busy === "reading" ? "주보를 읽는 중…" : service ? "다른 주보 올리기" : "주보 올리기"}
          </button>
          <p className="form-hint" aria-live="polite">
            {busy === "reading"
              ? "최대 1분 정도 걸려요. 이 화면을 그대로 두세요."
              : `PDF, JPG, PNG, WEBP · 20MB 이하 · ${remaining === null ? "하루 20번까지" : `오늘 ${remaining}번 남음`}`}
          </p>
        </div>
        <p className="form-hint">주보 파일은 분석을 위해 OpenAI(GPT)로 전송됩니다. PDF와 아래 자료 이름에 맞지 않는 이미지는 주보로 봅니다. 연락처나 헌금 명단처럼 개인정보가 있는 면은 빼고 예배 순서가 있는 면만 올려 주세요.</p>

        <div className="worship-ppt-materials">
          <p className="form-hint" aria-live="polite">
            {!ready
              ? "저장한 자료를 확인하는 중…"
              : loaded.length > 0
                ? `이 브라우저에 있는 자료: ${loaded.join(", ")}`
                : "주보에 적힌 새찬송가 장 번호와 성경 장절로 자료를 찾아요."}
            {loaded.length > 0 && <button type="button" className="worship-ppt-clear" disabled={busy !== null} onClick={() => void onClear()}>자료 지우기</button>}
          </p>
          {notice && <p className="form-hint" role="status">{notice}</p>}
          <details className="form-hint">
            <summary>교회 악보 · 교독문 · 사도신경을 직접 넣으려면</summary>
            <ul>
              <li>찬송가: 직접 등록한 악보가 한국찬송가공회 악보보다 우선해요. 예: 21.jpg, 여러 장이면 21-1.jpg, 21-2.jpg</li>
              <li>교독문: 교독문 23.txt 또는 교독문 23.jpg</li>
              <li>사도신경: 사도신경.txt 또는 사도신경.jpg</li>
            </ul>
          </details>
          <p className="form-hint">찬송가·교독문·사도신경 파일은 서버나 GPT로 보내지 않고 이 브라우저에만 저장해요. 여러 사람이 쓰는 컴퓨터라면 다 쓴 뒤 지워 주세요. 사용 권한이 있는 자료만 올려 주세요.</p>
        </div>
        {error && <p className="phone-msg phone-msg-error" role="alert">{error}</p>}

        {service && (
          <div className="worship-ppt-result">
            <p className="worship-ppt-check"><strong>{fileName}</strong>에서 찾은 순서예요. AI가 장 번호나 이름을 잘못 읽을 수 있으니 주보와 비교해 주세요.</p>
            {services.length > 1 && (
              <div className="worship-ppt-tabs" role="group" aria-label="PPT로 만들 예배">
                {services.map((s, i) => (
                  <button key={i} type="button" aria-pressed={i === active} onClick={() => setActive(i)}>{s.name || `예배 ${i + 1}`}</button>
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
            <ol className="worship-ppt-rows">
              {service.rows.map((r, i) => (
                <li key={r.id} className="worship-ppt-row">
                  <span className="worship-ppt-num" aria-hidden="true">{i + 1}</span>
                  <div className="worship-ppt-fields form-row">
                    <input aria-label={`${i + 1}번 순서`} placeholder="순서 (예: 찬송)" maxLength={40} value={r.item} onChange={(e) => updateRow(r.id, { item: e.target.value })} />
                    <input aria-label={`${i + 1}번 내용`} placeholder="내용 (예: 21장, 시편 23:1-6)" maxLength={120} value={r.detail} onChange={(e) => updateRow(r.id, { detail: e.target.value })} />
                    <input aria-label={`${i + 1}번 맡은 사람`} placeholder="맡은 사람" maxLength={40} value={r.leader} onChange={(e) => updateRow(r.id, { leader: e.target.value })} />
                    <div className="worship-ppt-content">
                      {contents.get(r.id)?.notes.map((n, k) => <span key={k} className={n.ok ? "ok" : "missing"}>{n.text}</span>)}
                      {(contents.get(r.id)?.blocks.length ?? 0) > 0 && (
                        <label><input type="checkbox" checked={r.include} onChange={(e) => updateRow(r.id, { include: e.target.checked })} /> PPT에 넣기</label>
                      )}
                      <details>
                        <summary>내용 직접 입력</summary>
                        <textarea aria-label={`${i + 1}번 내용 직접 입력`} rows={4} value={r.text} placeholder="여기에 적으면 불러온 자료 대신 이 내용이 들어가요." onChange={(e) => updateRow(r.id, { text: e.target.value })} />
                      </details>
                    </div>
                  </div>
                  <div className="worship-ppt-actions">
                    <button type="button" disabled={i === 0} onClick={() => moveRow(i, -1)} aria-label={`${i + 1}번 위로`}>↑</button>
                    <button type="button" disabled={i === service.rows.length - 1} onClick={() => moveRow(i, 1)} aria-label={`${i + 1}번 아래로`}>↓</button>
                    <button type="button" onClick={() => updateService({ rows: service.rows.filter((x) => x.id !== r.id) })} aria-label={`${i + 1}번 삭제`}>×</button>
                  </div>
                </li>
              ))}
            </ol>
            {verseFailed && (
              <p className="form-hint" role="status">
                불러오지 못한 성경 본문이 있어요.
                <button type="button" className="worship-ppt-clear" onClick={() => setVerses((current) => new Map([...current].filter(([, v]) => !("error" in v))))}>다시 불러오기</button>
              </p>
            )}
            <div className="worship-ppt-foot">
              <button type="button" className="btn btn-secondary" onClick={() => updateService({ rows: [...service.rows, toRow({ item: "", detail: null, leader: null })] })}>순서 추가</button>
              <button type="button" className="btn btn-primary" disabled={busy !== null || items.length === 0 || waiting.size > 0} onClick={() => void onDownload()}>
                {busy === "making" ? "PPT 만드는 중…" : waiting.size > 0 ? "성경 본문 불러오는 중…" : `PPT 내려받기 (${totalSlides}장)`}
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
