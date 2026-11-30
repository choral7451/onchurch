"use client";

import { useRef, useState } from "react";
import { ApiError, onchurchWorshipPpt, type WorshipOrderItem } from "@/lib/api-client";
import { addMaterials, EMPTY_MATERIALS, findContent, slideCount, type Materials } from "@/lib/worship-materials";
import { downloadWorshipPptx } from "@/lib/worship-pptx";

// 주보(PDF·사진)를 올리면 AI 가 예배 순서를 찾아 주고, 확인·수정한 뒤 PPT 로 내려받는 화면.
// 시험 기능이라 테스트 교회에만 보인다(서버도 같은 조건으로 막는다).

const ACCEPT = "application/pdf,image/jpeg,image/png,image/webp";
const MAX_BYTES = 20 * 1024 * 1024;

// include: 찾은 내용(악보·본문)을 PPT 에 넣을지, text: 직접 입력한 내용(있으면 자료 대신 쓴다)
type Row = { id: number; item: string; detail: string; leader: string; include: boolean; text: string };
type Service = { name: string; rows: Row[] };

type Props = {
  churchName: string;
  logoUrl: string | null;
  colors: { main: string; point: string };
};

export function WorshipPptEditor({ churchName, logoUrl, colors }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const nextId = useRef(1);
  const [busy, setBusy] = useState<"reading" | "making" | null>(null);
  const [error, setError] = useState("");
  const [fileName, setFileName] = useState("");
  const [remaining, setRemaining] = useState<number | null>(null);
  const [serviceDate, setServiceDate] = useState("");
  const [services, setServices] = useState<Service[]>([]);
  const [active, setActive] = useState(0);
  const service = services[active];
  const materialRef = useRef<HTMLInputElement>(null);
  const [materials, setMaterials] = useState<Materials>(EMPTY_MATERIALS);
  const [ignored, setIgnored] = useState<string[]>([]);
  const [loadingMaterials, setLoadingMaterials] = useState(false);

  async function onMaterials(files: File[]) {
    if (files.length === 0) return;
    setError("");
    setLoadingMaterials(true);
    try {
      const res = await addMaterials(materials, files);
      setMaterials(res.materials);
      setIgnored(res.ignored);
    } catch {
      setError("자료 파일을 읽지 못했어요. 파일을 확인해 주세요.");
    } finally {
      setLoadingMaterials(false);
    }
  }

  function toRow(it: WorshipOrderItem): Row {
    return { id: nextId.current++, item: it.item, detail: it.detail ?? "", leader: it.leader ?? "", include: true, text: "" };
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    setError("");
    if (!ACCEPT.split(",").includes(file.type)) {
      setError("PDF, JPG, PNG, WEBP 파일만 올릴 수 있어요.");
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

  const contents = new Map((service?.rows ?? []).map((r) => [r.id, findContent(r, materials)]));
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
    materials.bible && `성경${materials.bible.version ? ` ${materials.bible.version}` : ""} ${materials.bible.books.filter((b) => b.length > 0).length}권`,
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
        <p>주보를 올리면 AI가 예배 순서를 찾아요. 내용을 확인하고 고친 뒤 PPT로 내려받으세요.</p>
      </div>
      <div className="admin-section-body">
        <input
          ref={fileRef}
          type="file"
          accept={ACCEPT}
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = ""; // 같은 파일을 다시 골라도 동작하도록
            void onFile(file);
          }}
        />
        <div className="worship-ppt-upload">
          <button type="button" className={`btn ${service ? "btn-secondary" : "btn-primary"}`} disabled={busy !== null} onClick={() => fileRef.current?.click()}>
            {busy === "reading" ? "주보를 읽는 중…" : service ? "다른 주보 올리기" : "주보 올리기"}
          </button>
          <p className="form-hint" aria-live="polite">
            {busy === "reading"
              ? "최대 1분 정도 걸려요. 이 화면을 그대로 두세요."
              : `PDF, JPG, PNG, WEBP · 20MB 이하 · ${remaining === null ? "하루 20번까지" : `오늘 ${remaining}번 남음`}`}
          </p>
        </div>
        <p className="form-hint">올린 파일은 분석을 위해 OpenAI(GPT)로 전송됩니다. 연락처나 헌금 명단처럼 개인정보가 있는 면은 빼고 예배 순서가 있는 면만 올려 주세요.</p>

        <div className="worship-ppt-materials">
          <h3>찬송가 · 성경 · 교독문 · 사도신경</h3>
          <p className="form-hint">가지고 있는 파일을 한꺼번에 고르면 주보의 번호와 장절에 맞춰 PPT에 들어가요.</p>
          <ul className="form-hint">
            <li>성경: ‘창1:1 본문’ 형식의 txt 파일</li>
            <li>찬송가: 장 번호로 시작하는 이미지 (21.jpg, 여러 장이면 21-1.jpg, 21-2.jpg)</li>
            <li>교독문: 교독문 23.txt 또는 교독문 23.jpg</li>
            <li>사도신경: 사도신경.txt 또는 사도신경.jpg</li>
          </ul>
          <input
            ref={materialRef}
            type="file"
            multiple
            accept=".txt,image/jpeg,image/png,image/webp"
            hidden
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              e.target.value = "";
              void onMaterials(files);
            }}
          />
          <div className="worship-ppt-upload">
            <button type="button" className="btn btn-secondary" disabled={loadingMaterials || busy !== null} onClick={() => materialRef.current?.click()}>
              {loadingMaterials ? "자료를 읽는 중…" : "자료 불러오기"}
            </button>
            <p className="form-hint" aria-live="polite">{loaded.length > 0 ? `불러온 자료: ${loaded.join(", ")}` : "아직 불러온 자료가 없어요."}</p>
          </div>
          {ignored.length > 0 && <p className="form-hint" role="status">알아볼 수 없어 뺀 파일: {ignored.slice(0, 5).join(", ")}{ignored.length > 5 ? ` 외 ${ignored.length - 5}개` : ""}</p>}
          <p className="form-hint">이 자료는 지금 이 브라우저에서만 쓰고 서버나 GPT로 보내지 않아요. 새로고침하거나 다른 메뉴로 가면 다시 불러와야 해요. 사용 권한이 있는 자료만 넣어 주세요.</p>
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
            <div className="worship-ppt-foot">
              <button type="button" className="btn btn-secondary" onClick={() => updateService({ rows: [...service.rows, toRow({ item: "", detail: null, leader: null })] })}>순서 추가</button>
              <button type="button" className="btn btn-primary" disabled={busy !== null || items.length === 0} onClick={() => void onDownload()}>
                {busy === "making" ? "PPT 만드는 중…" : `PPT 내려받기 (${totalSlides}장)`}
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
