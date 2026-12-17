"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import {
  ApiError,
  onchurchPastor,
  onchurchVision,
  onchurchHistory,
  onchurchStaff,
  uploadImages,
  type Pastor,
  type PastorWriteInput,
  type VisionItem,
  type VisionWriteInput,
  type HistoryItem,
  type HistoryWriteInput,
  type StaffMember,
  type StaffWriteInput,
} from "@/lib/api-client";
import { DragHandle } from "@/components/admin/drag-handle";
import { useDragSort } from "@/lib/use-drag-sort";
import { applyReorder } from "@/lib/admin-reorder";
import { MissingHint } from "@/components/admin/missing-hint";
import { normalizeAboutTabOrder, type AboutTabKey } from "@/lib/about-tabs";

type SectionKey = "pastor" | "vision" | "history" | "staff";

type AboutVisibility = { vision: boolean; history: boolean; staff: boolean };
// 테스트 교회(optional)는 교회 소개·예배 안내를 끌 수 있어 입력 칸의 '*' 필수 표시도 숨긴다.
// 항목 저장에 필요한 값 검사는 그대로 두고, 빠뜨리면 저장 시 오류 문구로 알린다.
const OptionalContext = createContext(false);
function RequiredMark() {
  return useContext(OptionalContext) ? null : <span className="required-mark" aria-hidden="true">*</span>;
}

type AboutEditorProps = {
  visibility: AboutVisibility;
  onToggleVisibility: (key: keyof AboutVisibility, on: boolean) => void;
  onChanged?: () => void;
  // 홈페이지 교회 소개 탭 순서. 없으면 순서 변경 UI 를 숨긴다.
  tabOrder?: AboutTabKey[];
  onReorderTabs?: (next: AboutTabKey[]) => void;
  // 테스트 교회: 교회 소개를 메뉴에서 끌 수 있어 '필수' 표시를 하지 않는다.
  optional?: boolean;
};

const EMPTY_PASTOR: PastorWriteInput = {
  name: "",
  role: "담임목사",
  eng: "",
  message: "",
  longMessage: "",
  photoUrl: "",
};

const EMPTY_VISION: VisionWriteInput = { ko: "", en: "", description: "", sortOrder: 0 };
const EMPTY_HISTORY: HistoryWriteInput = { year: "", title: "", description: "", sortOrder: 0 };
const EMPTY_STAFF: StaffWriteInput = { name: "", groupName: "", role: "", area: "", photoUrl: "", phone: "", email: "", sortOrder: 0 };

type Status = "idle" | "loading" | "saving" | "deleting";

// 관리자 화면의 'pastor' 칩 = 홈페이지의 'greeting'(담임목사 인사) 탭.
const toSectionKey = (k: AboutTabKey): SectionKey => (k === "greeting" ? "pastor" : k);

export function AboutEditor({ visibility, onToggleVisibility, onChanged, tabOrder, onReorderTabs, optional = false }: AboutEditorProps) {
  const [section, setSection] = useState<SectionKey>("pastor");
  const order = normalizeAboutTabOrder(tabOrder);
  const sectionsInOrder = order.map(toSectionKey);
  const canReorder = !!onReorderTabs;
  function moveTab(from: number, to: number) {
    if (!onReorderTabs || to < 0 || to >= order.length || from === to) return;
    const next = order.slice();
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    onReorderTabs(next);
  }
  const { getItemProps: getTabDragProps } = useDragSort(order.length, moveTab);

  const subLabel: Record<SectionKey, string> = {
    pastor: "담임목사",
    vision: "비전",
    history: "연혁",
    staff: "섬김의 사람들",
  };

  return (
    <section className="admin-section">
      <div className="admin-section-head">
        <div className="admin-section-eyebrow">ABOUT</div>
        <h2>교회 소개 {!optional && <span className="admin-sidebar-pill complete" style={{ fontSize: 10, marginLeft: 8, verticalAlign: "middle" }}>필수</span>}</h2>
        <p>{optional ? "담임목사 · 비전 · 연혁 · 섬김의 사람들을 입력하세요. 비전 · 연혁 · 섬김의 사람들은 공개 여부를 선택할 수 있습니다." : "담임목사 인사말은 필수입니다. 비전 · 연혁 · 섬김의 사람들은 공개 여부를 선택할 수 있습니다."}</p>
      </div>

      <div className="admin-section-body" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        <div className="chips">
          {sectionsInOrder.map((s, idx) => {
            const isPastor = s === "pastor";
            const isOn = isPastor ? true : visibility[s as keyof AboutVisibility];
            const isActive = section === s;
            return (
              <div
                key={s}
                className={`chip ${isActive ? "active" : ""}`}
                onClick={() => setSection(s)}
                style={{ display: "inline-flex", alignItems: "center", gap: 8, ...(canReorder ? { cursor: "grab" } : {}) }}
                {...(canReorder ? getTabDragProps(idx) : {})}
              >
                {canReorder && isActive && idx > 0 && (
                  <button type="button" className="about-tab-move" aria-label={`${subLabel[s]} 탭을 앞으로`} title="앞으로" onClick={(e) => { e.stopPropagation(); moveTab(idx, idx - 1); }}>‹</button>
                )}
                <span>{subLabel[s]}</span>
                {isPastor ? (
                  !optional && <span className="required-mark" aria-hidden="true">*</span>
                ) : (
                  <span className={`admin-sidebar-pill ${isOn ? "complete" : "optional"}`} style={{ fontSize: 10 }}>
                    {isOn ? "공개" : "비공개"}
                  </span>
                )}
                {canReorder && isActive && idx < order.length - 1 && (
                  <button type="button" className="about-tab-move" aria-label={`${subLabel[s]} 탭을 뒤로`} title="뒤로" onClick={(e) => { e.stopPropagation(); moveTab(idx, idx + 1); }}>›</button>
                )}
              </div>
            );
          })}
        </div>
        {canReorder && (
          <p style={{ margin: "-6px 0 0", color: "var(--muted)", fontSize: 12.5 }}>
            이 순서대로 홈페이지 교회 소개 탭이 보입니다. 끌어서 옮기거나, 선택한 탭의 ‹ › 로 바꿀 수 있어요. 맨 앞 탭이 처음 열립니다.
          </p>
        )}

        <OptionalContext.Provider value={optional}>
          {section === "pastor" && <PastorEditor onChanged={onChanged} />}
          {section === "vision" && (
            <VisionEditor visible={visibility.vision} onToggleVisible={(on) => onToggleVisibility("vision", on)} />
          )}
          {section === "history" && (
            <HistoryEditor visible={visibility.history} onToggleVisible={(on) => onToggleVisibility("history", on)} />
          )}
          {section === "staff" && (
            <StaffEditor visible={visibility.staff} onToggleVisible={(on) => onToggleVisibility("staff", on)} />
          )}
        </OptionalContext.Provider>
      </div>
    </section>
  );
}

function SectionVisibilityToggle({ label, visible, onToggle }: { label: string; visible: boolean; onToggle: (on: boolean) => void }) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
        padding: "12px 16px",
        border: "1px solid var(--line)",
        borderRadius: "var(--r-md)",
        background: visible ? "var(--surface)" : "var(--bg-tinted)",
      }}
    >
      <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
        <strong style={{ fontSize: 14 }}>{label} 섹션 공개</strong>
        <span style={{ color: "var(--muted)", fontSize: 12.5 }}>
          {visible ? "사이트 방문자에게 노출됩니다." : "관리자만 볼 수 있고 공개 페이지에서는 숨겨집니다."}
        </span>
      </div>
      <button
        type="button"
        className={`toggle ${visible ? "on" : ""}`}
        onClick={() => onToggle(!visible)}
        aria-pressed={visible}
        aria-label={`${label} 섹션 공개 토글`}
      />
    </div>
  );
}

function PhotoUploadField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string | null;
  onChange: (url: string | null) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [errMsg, setErrMsg] = useState("");

  async function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setErrMsg("이미지 파일만 업로드할 수 있습니다.");
      return;
    }
    setErrMsg("");
    setUploading(true);
    try {
      const [uploaded] = await uploadImages([file]);
      if (uploaded?.url) onChange(uploaded.url);
    } catch (err) {
      setErrMsg(err instanceof ApiError ? err.message : "업로드에 실패했습니다.");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  return (
    <div className="form-row full">
      <label>{label}</label>
      <div style={{ display: "flex", alignItems: "flex-start", gap: 16 }}>
        <div
          style={{
            width: 96,
            height: 96,
            borderRadius: "var(--r-md)",
            border: "1px dashed var(--muted-2)",
            background: "var(--surface-2)",
            overflow: "hidden",
            display: "grid",
            placeItems: "center",
            flexShrink: 0,
          }}
        >
          {value ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={value} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          ) : (
            <span style={{ color: "var(--muted)", fontSize: 11 }}>미리보기</span>
          )}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 6, alignItems: "flex-start" }}>
          <input ref={fileRef} type="file" accept="image/*" onChange={onPick} style={{ display: "none" }} />
          <button type="button" className="btn btn-secondary" onClick={() => fileRef.current?.click()} disabled={uploading}>
            {uploading ? "업로드 중..." : value ? "사진 변경" : "사진 업로드"}
          </button>
          {value && (
            <button type="button" className="btn btn-ghost" onClick={() => onChange(null)} disabled={uploading}>
              제거
            </button>
          )}
          <span className="form-hint" style={{ fontSize: 12 }}>JPG/PNG · 최대 32MB</span>
          {errMsg && <span style={{ color: "oklch(0.55 0.18 28)", fontSize: 12 }}>{errMsg}</span>}
        </div>
      </div>
    </div>
  );
}

function PastorEditor({ onChanged }: { onChanged?: () => void }) {
  const [pastor, setPastor] = useState<Pastor | null>(null);
  const [draft, setDraft] = useState<PastorWriteInput>(EMPTY_PASTOR);
  const [status, setStatus] = useState<Status>("loading");
  const [errMsg, setErrMsg] = useState<string>("");
  const [savedMsg, setSavedMsg] = useState<string>("");

  useEffect(() => {
    void load();
  }, []);

  async function load() {
    setStatus("loading");
    setErrMsg("");
    try {
      const res = await onchurchPastor.getMine();
      setPastor(res.pastor);
      if (res.pastor) {
        setDraft({
          name: res.pastor.name,
          role: res.pastor.role ?? "",
          eng: res.pastor.eng ?? "",
          message: res.pastor.message ?? "",
          longMessage: res.pastor.longMessage ?? "",
          photoUrl: res.pastor.photoUrl ?? "",
        });
      }
    } catch (err) {
      setErrMsg(err instanceof ApiError ? err.message : "담임목사 정보를 불러오지 못했습니다.");
    } finally {
      setStatus("idle");
    }
  }

  async function save() {
    if (!draft.name.trim()) {
      setErrMsg("이름은 필수입니다.");
      return;
    }
    setStatus("saving");
    setErrMsg("");
    setSavedMsg("");
    try {
      const updated = await onchurchPastor.upsertMine({
        name: draft.name.trim(),
        role: (draft.role ?? "").trim() || null,
        eng: (draft.eng ?? "").trim() || null,
        message: draft.message ?? null,
        longMessage: null,
        photoUrl: (draft.photoUrl ?? "").trim() || null,
      });
      setPastor(updated);
      setSavedMsg("저장되었습니다.");
      setTimeout(() => setSavedMsg(""), 2000);
      onChanged?.();
    } catch (err) {
      setErrMsg(err instanceof ApiError ? err.message : "저장에 실패했습니다.");
    } finally {
      setStatus("idle");
    }
  }

  if (status === "loading") return <p style={{ color: "var(--muted)" }}>불러오는 중...</p>;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {errMsg && <div className="phone-msg phone-msg-error">{errMsg}</div>}
      {savedMsg && <div className="phone-msg phone-msg-success">{savedMsg}</div>}
      <div className="form-grid">
        <div className="form-row">
          <label>이름 <RequiredMark /></label>
          <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="홍길동" required />
        </div>
        <div className="form-row">
          <label>직책</label>
          <input value={draft.role ?? ""} onChange={(e) => setDraft({ ...draft, role: e.target.value })} placeholder="담임목사" />
        </div>
        <div className="form-row">
          <label>영문 이름</label>
          <input value={draft.eng ?? ""} onChange={(e) => setDraft({ ...draft, eng: e.target.value })} placeholder="HONG GIL-DONG" />
        </div>
        <PhotoUploadField
          label="사진"
          value={draft.photoUrl ?? null}
          onChange={(url) => setDraft({ ...draft, photoUrl: url ?? "" })}
        />
        <div className="form-row full">
          <label>인사말</label>
          <textarea rows={8} value={draft.message ?? ""} onChange={(e) => setDraft({ ...draft, message: e.target.value })} placeholder="성도들과 방문자에게 전하고 싶은 인사말을 적어주세요." />
        </div>
      </div>
      <div style={{ display: "flex", justifyContent: "flex-end" }}>
        <MissingHint fields={[["이름", !draft.name.trim()]]} />
        <button type="button" className="btn btn-primary" onClick={save} disabled={status === "saving" || !draft.name.trim()}>
          {status === "saving" ? "저장 중..." : pastor ? "수정 저장" : "등록"}
        </button>
      </div>
    </div>
  );
}

function VisionEditor({ visible, onToggleVisible }: { visible: boolean; onToggleVisible: (on: boolean) => void }) {
  const [items, setItems] = useState<VisionItem[]>([]);
  const [editing, setEditing] = useState<number | null>(null);
  const [draft, setDraft] = useState<VisionWriteInput>(EMPTY_VISION);
  const [status, setStatus] = useState<Status>("loading");
  const [errMsg, setErrMsg] = useState<string>("");
  const dragDisabled = editing !== null || status === "saving" || status === "deleting";
  const { getItemProps } = useDragSort(items.length, (f, t) => void move(f, t));

  useEffect(() => { void load(); }, []);

  async function load() {
    setStatus("loading"); setErrMsg("");
    try { setItems(await onchurchVision.listMine()); }
    catch (err) { setErrMsg(err instanceof ApiError ? err.message : "비전 목록을 불러오지 못했습니다."); }
    finally { setStatus("idle"); }
  }

  function startNew() { setEditing(0); setDraft({ ...EMPTY_VISION, sortOrder: items.length }); }
  function startEdit(it: VisionItem) {
    setEditing(it.id);
    setDraft({ ko: it.ko, en: it.en ?? "", description: it.description ?? "", sortOrder: it.sortOrder });
  }
  function cancel() { setEditing(null); setDraft(EMPTY_VISION); setErrMsg(""); }

  async function save() {
    if (!draft.ko.trim()) { setErrMsg("한글 키워드는 필수입니다."); return; }
    setStatus("saving"); setErrMsg("");
    try {
      const payload: VisionWriteInput = {
        ko: draft.ko.trim(),
        en: (draft.en ?? "").trim() || null,
        description: draft.description ?? null,
        sortOrder: Number(draft.sortOrder) || 0,
      };
      if (editing === 0 || editing === null) await onchurchVision.create(payload);
      else await onchurchVision.update(editing, payload);
      cancel(); await load();
    } catch (err) { setErrMsg(err instanceof ApiError ? err.message : "저장에 실패했습니다."); }
    finally { setStatus("idle"); }
  }

  async function remove(id: number) {
    if (!confirm("이 비전 항목을 삭제할까요?")) return;
    setStatus("deleting"); setErrMsg("");
    try { await onchurchVision.remove(id); await load(); }
    catch (err) { setErrMsg(err instanceof ApiError ? err.message : "삭제에 실패했습니다."); }
    finally { setStatus("idle"); }
  }

  async function move(fromIndex: number, toIndex: number) {
    setStatus("saving"); setErrMsg("");
    try {
      await applyReorder(items, fromIndex, toIndex, (it, next) =>
        onchurchVision.update(it.id, {
          ko: it.ko,
          en: it.en ?? null,
          description: it.description ?? null,
          sortOrder: next,
        }),
      );
      await load();
    } catch (err) { setErrMsg(err instanceof ApiError ? err.message : "순서 변경에 실패했습니다."); }
    finally { setStatus("idle"); }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <SectionVisibilityToggle label="비전" visible={visible} onToggle={onToggleVisible} />
      {errMsg && <div className="phone-msg phone-msg-error">{errMsg}</div>}
      <div style={{ display: "flex", justifyContent: "flex-end" }}>
        <button type="button" className="btn btn-primary" onClick={startNew} disabled={editing !== null}>+ 비전 추가</button>
      </div>
      {editing !== null && (
        <div className="admin-banner-card editing">
          <div className="form-grid">
            <div className="form-row">
              <label>한글 <RequiredMark /></label>
              <input value={draft.ko} onChange={(e) => setDraft({ ...draft, ko: e.target.value })} placeholder="예배하는" required />
            </div>
            <div className="form-row">
              <label>영문</label>
              <input value={draft.en ?? ""} onChange={(e) => setDraft({ ...draft, en: e.target.value })} placeholder="WORSHIP" />
            </div>
            <div className="form-row full">
              <label>설명</label>
              <textarea rows={3} value={draft.description ?? ""} onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 12 }}>
            <button type="button" className="btn btn-ghost" onClick={cancel} disabled={status === "saving"}>취소</button>
            <MissingHint fields={[["한글", !draft.ko.trim()]]} />
            <button type="button" className="btn btn-primary" onClick={save} disabled={status === "saving" || !draft.ko.trim()}>
              {status === "saving" ? "저장 중..." : "저장"}
            </button>
          </div>
        </div>
      )}
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {status === "loading" && <p style={{ color: "var(--muted)" }}>불러오는 중...</p>}
        {status !== "loading" && items.length === 0 && editing === null && (
          <p style={{ color: "var(--muted)" }}>등록된 비전이 없습니다.</p>
        )}
        {items.map((it, idx) => (
          <div
            key={it.id}
            className="admin-banner-card"
            {...(dragDisabled ? {} : getItemProps(idx))}
          >
            <DragHandle disabled={dragDisabled} />
            <div style={{ flex: 1 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4, flexWrap: "wrap" }}>
                <strong>{it.ko}</strong>
                {it.en && <span style={{ color: "var(--muted)", fontSize: 12 }}>· {it.en}</span>}
              </div>
              {it.description && <div style={{ color: "var(--muted)", fontSize: 13 }}>{it.description}</div>}
            </div>
            <div style={{ display: "flex", gap: 6, alignSelf: "flex-start" }}>
              <button type="button" className="btn btn-ghost" onClick={() => startEdit(it)} disabled={editing !== null}>편집</button>
              <button type="button" className="btn btn-ghost" onClick={() => remove(it.id)} disabled={status === "deleting"}>삭제</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function HistoryEditor({ visible, onToggleVisible }: { visible: boolean; onToggleVisible: (on: boolean) => void }) {
  const [items, setItems] = useState<HistoryItem[]>([]);
  const [editing, setEditing] = useState<number | null>(null);
  const [draft, setDraft] = useState<HistoryWriteInput>(EMPTY_HISTORY);
  const [status, setStatus] = useState<Status>("loading");
  const [errMsg, setErrMsg] = useState<string>("");
  const dragDisabled = editing !== null || status === "saving" || status === "deleting";
  const { getItemProps } = useDragSort(items.length, (f, t) => void move(f, t));

  useEffect(() => { void load(); }, []);

  async function load() {
    setStatus("loading"); setErrMsg("");
    try { setItems(await onchurchHistory.listMine()); }
    catch (err) { setErrMsg(err instanceof ApiError ? err.message : "연혁 목록을 불러오지 못했습니다."); }
    finally { setStatus("idle"); }
  }

  function startNew() { setEditing(0); setDraft({ ...EMPTY_HISTORY, sortOrder: items.length }); }
  function startEdit(it: HistoryItem) {
    setEditing(it.id);
    setDraft({ year: it.year, title: it.title, description: it.description ?? "", sortOrder: it.sortOrder });
  }
  function cancel() { setEditing(null); setDraft(EMPTY_HISTORY); setErrMsg(""); }

  async function save() {
    if (!draft.year.trim() || !draft.title.trim()) { setErrMsg("연도와 제목은 필수입니다."); return; }
    setStatus("saving"); setErrMsg("");
    try {
      const payload: HistoryWriteInput = {
        year: draft.year.trim(),
        title: draft.title.trim(),
        description: draft.description ?? null,
        sortOrder: Number(draft.sortOrder) || 0,
      };
      if (editing === 0 || editing === null) await onchurchHistory.create(payload);
      else await onchurchHistory.update(editing, payload);
      cancel(); await load();
    } catch (err) { setErrMsg(err instanceof ApiError ? err.message : "저장에 실패했습니다."); }
    finally { setStatus("idle"); }
  }

  async function remove(id: number) {
    if (!confirm("이 연혁 항목을 삭제할까요?")) return;
    setStatus("deleting"); setErrMsg("");
    try { await onchurchHistory.remove(id); await load(); }
    catch (err) { setErrMsg(err instanceof ApiError ? err.message : "삭제에 실패했습니다."); }
    finally { setStatus("idle"); }
  }

  async function move(fromIndex: number, toIndex: number) {
    setStatus("saving"); setErrMsg("");
    try {
      await applyReorder(items, fromIndex, toIndex, (it, next) =>
        onchurchHistory.update(it.id, {
          year: it.year,
          title: it.title,
          description: it.description ?? null,
          sortOrder: next,
        }),
      );
      await load();
    } catch (err) { setErrMsg(err instanceof ApiError ? err.message : "순서 변경에 실패했습니다."); }
    finally { setStatus("idle"); }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <SectionVisibilityToggle label="연혁" visible={visible} onToggle={onToggleVisible} />
      {errMsg && <div className="phone-msg phone-msg-error">{errMsg}</div>}
      <div style={{ display: "flex", justifyContent: "flex-end" }}>
        <button type="button" className="btn btn-primary" onClick={startNew} disabled={editing !== null}>+ 연혁 추가</button>
      </div>
      {editing !== null && (
        <div className="admin-banner-card editing">
          <div className="form-grid">
            <div className="form-row">
              <label>연도 <RequiredMark /></label>
              <input value={draft.year} onChange={(e) => setDraft({ ...draft, year: e.target.value })} placeholder="1979" required />
            </div>
            <div className="form-row">
              <label>제목 <RequiredMark /></label>
              <input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} placeholder="교회 설립" required />
            </div>
            <div className="form-row full">
              <label>설명</label>
              <textarea rows={3} value={draft.description ?? ""} onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 12 }}>
            <button type="button" className="btn btn-ghost" onClick={cancel} disabled={status === "saving"}>취소</button>
            <MissingHint fields={[["연도", !draft.year.trim()], ["제목", !draft.title.trim()]]} />
            <button type="button" className="btn btn-primary" onClick={save} disabled={status === "saving" || !draft.year.trim() || !draft.title.trim()}>
              {status === "saving" ? "저장 중..." : "저장"}
            </button>
          </div>
        </div>
      )}
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {status === "loading" && <p style={{ color: "var(--muted)" }}>불러오는 중...</p>}
        {status !== "loading" && items.length === 0 && editing === null && (
          <p style={{ color: "var(--muted)" }}>등록된 연혁이 없습니다.</p>
        )}
        {items.map((it, idx) => (
          <div
            key={it.id}
            className="admin-banner-card"
            {...(dragDisabled ? {} : getItemProps(idx))}
          >
            <DragHandle disabled={dragDisabled} />
            <div style={{ flex: 1 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4, flexWrap: "wrap" }}>
                <strong>{it.year}</strong>
                <span>· {it.title}</span>
              </div>
              {it.description && <div style={{ color: "var(--muted)", fontSize: 13 }}>{it.description}</div>}
            </div>
            <div style={{ display: "flex", gap: 6, alignSelf: "flex-start" }}>
              <button type="button" className="btn btn-ghost" onClick={() => startEdit(it)} disabled={editing !== null}>편집</button>
              <button type="button" className="btn btn-ghost" onClick={() => remove(it.id)} disabled={status === "deleting"}>삭제</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// 섬김의 사람들: 그룹별로 묶어서 편집한다.
// - 그룹 순서·그룹 안 순서는 모두 하나의 sortOrder 로 저장(그룹을 차례로 이어 붙인 순서).
// - 다른 그룹의 행 위로 끌어다 놓으면 그 그룹으로 옮겨진다.
// - 그룹은 사람이 한 명이라도 있어야 존재한다(별도 테이블 없음).
type StaffGroup = { name: string | null; members: StaffMember[] };
type StaffForm = { mode: "new"; group: string | null } | { mode: "edit"; id: number } | null;

function groupStaffForAdmin(items: StaffMember[]): StaffGroup[] {
  const named = new Map<string, StaffMember[]>();
  const none: StaffMember[] = [];
  for (const s of [...items].sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id)) {
    const key = s.groupName?.trim();
    if (!key) { none.push(s); continue; }
    const list = named.get(key);
    if (list) list.push(s); else named.set(key, [s]);
  }
  const groups: StaffGroup[] = [...named].map(([name, members]) => ({ name, members }));
  if (none.length > 0 || groups.length === 0) groups.push({ name: null, members: none });
  return groups;
}

function staffToInput(it: StaffMember, patch: Partial<StaffWriteInput> = {}): StaffWriteInput {
  return {
    name: it.name,
    groupName: it.groupName ?? null,
    role: it.role ?? null,
    area: it.area ?? null,
    photoUrl: it.photoUrl ?? null,
    phone: it.phone ?? null,
    email: it.email ?? null,
    sortOrder: it.sortOrder,
    ...patch,
  };
}

// 관리자 화면 전체가 <form onSubmit={onSave}> 안에 있어 여기서는 <form> 을 쓰면 안 된다
// (중첩 form 의 submit 이 바깥 onSave 까지 올라가 사이트 전체 저장이 실행됨).
// 대신 div 에서 Enter/Esc 를 직접 처리하고, Enter 의 기본 동작(바깥 form 암묵 제출)을 막는다.
function enterEscHandler(onEnter: () => void, onEsc: () => void) {
  return (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.nativeEvent.isComposing) return; // 한글 조합 중 Enter 는 무시
    if (e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT") { e.preventDefault(); onEnter(); }
    else if (e.key === "Escape") { e.preventDefault(); onEsc(); }
  };
}

function StaffEditor({ visible, onToggleVisible }: { visible: boolean; onToggleVisible: (on: boolean) => void }) {
  const [items, setItems] = useState<StaffMember[]>([]);
  const [form, setForm] = useState<StaffForm>(null);
  const [status, setStatus] = useState<Status>("loading");
  const [errMsg, setErrMsg] = useState<string>("");
  const [renaming, setRenaming] = useState<{ from: string; to: string } | null>(null);
  const [creatingGroup, setCreatingGroup] = useState<string | null>(null);

  const groups = groupStaffForAdmin(items);
  const ordered = groups.flatMap((g) => g.members);
  const groupNames = groups.map((g) => g.name).filter((n): n is string => !!n);
  const hasGroups = groupNames.length > 0;
  const busy = status === "saving" || status === "deleting";
  const dragDisabled = form !== null || renaming !== null || busy;
  const { getItemProps } = useDragSort(ordered.length, (f, t) => void moveTo(f, t));

  useEffect(() => { void load(); }, []);

  async function load() {
    setStatus((s) => (s === "loading" ? s : "loading"));
    try { setItems(await onchurchStaff.listMine()); }
    catch (err) { setErrMsg(err instanceof ApiError ? err.message : "섬김의 사람들 목록을 불러오지 못했습니다."); }
    finally { setStatus("idle"); }
  }

  // 새 순서(그룹 포함)를 화면에 먼저 반영하고, 바뀐 행만 서버에 저장한다.
  async function persist(next: StaffMember[]) {
    const normalized = next.map((it, i) => ({ ...it, sortOrder: i }));
    const before = new Map(items.map((it) => [it.id, it]));
    setItems(normalized);
    setStatus("saving"); setErrMsg("");
    try {
      await Promise.all(
        normalized
          .filter((it) => {
            const b = before.get(it.id);
            return !b || b.sortOrder !== it.sortOrder || (b.groupName ?? null) !== (it.groupName ?? null);
          })
          .map((it) => onchurchStaff.update(it.id, staffToInput(it))),
      );
    } catch (err) {
      setErrMsg(err instanceof ApiError ? err.message : "변경 내용을 저장하지 못했습니다.");
    } finally {
      setStatus("idle");
      await load();
    }
  }

  function moveTo(fromIndex: number, toIndex: number) {
    const target = ordered[toIndex];
    const next = ordered.slice();
    const [moved] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, { ...moved, groupName: target.groupName ?? null });
    return persist(next);
  }

  function moveGroup(index: number, dir: -1 | 1) {
    const named = groups.filter((g) => g.name !== null);
    const j = index + dir;
    if (j < 0 || j >= named.length) return;
    [named[index], named[j]] = [named[j], named[index]];
    const rest = groups.filter((g) => g.name === null);
    return persist([...named, ...rest].flatMap((g) => g.members));
  }

  function renameGroup() {
    if (!renaming || busy) return;
    const to = renaming.to.trim();
    setRenaming(null);
    if (!to || to === renaming.from) return;
    return persist(ordered.map((it) => (it.groupName?.trim() === renaming.from ? { ...it, groupName: to } : it)));
  }

  function ungroup(name: string) {
    if (!confirm(`'${name}' 그룹을 해제할까요? 사람은 삭제되지 않고 '그룹 없음'으로 옮겨집니다.`)) return;
    const moved = ordered.filter((it) => it.groupName?.trim() === name).map((it) => ({ ...it, groupName: null }));
    return persist([...ordered.filter((it) => it.groupName?.trim() !== name), ...moved]);
  }

  // 그룹 끝(또는 맨 끝)에 새 사람이 들어갈 sortOrder 를 만든다. 저장 후 persist 로 다시 0..n 정규화.
  async function saveForm(draft: StaffWriteInput) {
    if (!form) return;
    setStatus("saving"); setErrMsg("");
    try {
      if (form.mode === "edit") {
        const groupChanged = (items.find((it) => it.id === form.id)?.groupName ?? null) !== (draft.groupName ?? null);
        const saved = await onchurchStaff.update(form.id, draft);
        setForm(null);
        if (groupChanged) {
          // 다른 그룹으로 옮겼으면 그 그룹의 끝으로 보낸다.
          const rest = ordered.filter((it) => it.id !== form.id);
          const lastIdx = rest.map((it) => it.groupName ?? null).lastIndexOf(saved.groupName ?? null);
          rest.splice(lastIdx < 0 ? rest.length : lastIdx + 1, 0, saved);
          await persist(rest);
        } else {
          await load();
        }
      } else {
        const created = await onchurchStaff.create({ ...draft, sortOrder: ordered.length });
        setForm(null);
        const lastIdx = ordered.map((it) => it.groupName ?? null).lastIndexOf(created.groupName ?? null);
        const next = ordered.slice();
        next.splice(lastIdx < 0 ? next.length : lastIdx + 1, 0, created);
        await persist(next);
      }
    } catch (err) {
      setErrMsg(err instanceof ApiError ? err.message : "저장에 실패했습니다.");
      setStatus("idle");
    }
  }

  async function remove(it: StaffMember) {
    if (!confirm(`${it.name} 님을 삭제할까요?`)) return;
    setStatus("deleting"); setErrMsg("");
    try { await onchurchStaff.remove(it.id); await load(); }
    catch (err) { setErrMsg(err instanceof ApiError ? err.message : "삭제에 실패했습니다."); setStatus("idle"); }
  }

  function startCreateGroup() {
    const name = (creatingGroup ?? "").trim();
    if (!name) return;
    setCreatingGroup(null);
    setForm({ mode: "new", group: name });
  }

  const formFor = (group: string | null) => (
    <StaffFormCard
      key="staff-form"
      initial={form?.mode === "edit" ? staffToInput(items.find((it) => it.id === form.id)!) : { ...EMPTY_STAFF, groupName: group }}
      groupNames={groupNames}
      saving={status === "saving"}
      isNew={form?.mode !== "edit"}
      onCancel={() => { setForm(null); setErrMsg(""); }}
      onSave={saveForm}
    />
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <SectionVisibilityToggle label="섬김의 사람들" visible={visible} onToggle={onToggleVisible} />
      {errMsg && <div className="phone-msg phone-msg-error">{errMsg}</div>}

      <div className="staff-admin-toolbar">
        {creatingGroup !== null ? (
          <div
            className="staff-admin-inline"
            onKeyDown={enterEscHandler(startCreateGroup, () => setCreatingGroup(null))}
          >
            <input
              autoFocus
              value={creatingGroup}
              onChange={(e) => setCreatingGroup(e.target.value)}
              placeholder="그룹 이름 (예: 교역자, 장로, 찬양팀)"
              maxLength={80}
            />
            <button type="button" className="btn btn-primary" onClick={startCreateGroup} disabled={!creatingGroup.trim()}>만들고 사람 추가</button>
            <button type="button" className="btn btn-ghost" onClick={() => setCreatingGroup(null)}>취소</button>
          </div>
        ) : (
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setCreatingGroup("")} disabled={form !== null || busy}>+ 그룹 만들기</button>
          </>
        )}
      </div>

      {status === "loading" && items.length === 0 && <p style={{ color: "var(--muted)" }}>불러오는 중...</p>}

      {!(status === "loading" && items.length === 0) && groups.map((g) => {
        const namedIndex = g.name ? groupNames.indexOf(g.name) : -1;
        const isRenaming = renaming && g.name && renaming.from === g.name;
        const addingHere = form?.mode === "new" && (form.group ?? null) === g.name;
        // 새 그룹 만들기 직후(아직 사람이 없는 그룹)는 아래 별도 블록에서 폼을 보여준다.
        return (
          <section key={g.name ?? "__none"} className="staff-admin-group">
            {hasGroups && (
              <header className="staff-admin-group-head">
                {isRenaming ? (
                  <div className="staff-admin-inline" onKeyDown={enterEscHandler(() => void renameGroup(), () => setRenaming(null))}>
                    <input autoFocus value={renaming.to} maxLength={80} onChange={(e) => setRenaming({ ...renaming, to: e.target.value })} />
                    <button type="button" className="btn btn-primary" onClick={() => void renameGroup()}>저장</button>
                    <button type="button" className="btn btn-ghost" onClick={() => setRenaming(null)}>취소</button>
                  </div>
                ) : (
                  <>
                    <strong className="staff-admin-group-name">{g.name ?? "그룹 없음"}</strong>
                    <span className="staff-admin-group-count">{g.members.length}명</span>
                    <div className="staff-admin-group-actions">
                      {g.name && (
                        <>
                          <button type="button" className="staff-admin-icon" title="그룹을 위로" aria-label="그룹을 위로" onClick={() => void moveGroup(namedIndex, -1)} disabled={dragDisabled || namedIndex === 0}>↑</button>
                          <button type="button" className="staff-admin-icon" title="그룹을 아래로" aria-label="그룹을 아래로" onClick={() => void moveGroup(namedIndex, 1)} disabled={dragDisabled || namedIndex === groupNames.length - 1}>↓</button>
                          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRenaming({ from: g.name!, to: g.name! })} disabled={dragDisabled}>이름 변경</button>
                          <button type="button" className="btn btn-ghost btn-sm" onClick={() => void ungroup(g.name!)} disabled={dragDisabled}>그룹 해제</button>
                        </>
                      )}
                    </div>
                  </>
                )}
              </header>
            )}

            <div className="staff-admin-list">
              {g.members.length === 0 && !addingHere && (
                <p className="staff-admin-empty">등록된 사람이 없습니다. 아래 버튼으로 추가하세요.</p>
              )}
              {g.members.map((it) => {
                if (form?.mode === "edit" && form.id === it.id) return formFor(g.name);
                const idx = ordered.indexOf(it);
                return (
                  <div key={it.id} className="admin-banner-card staff-admin-row" {...(dragDisabled ? {} : getItemProps(idx))}>
                    <DragHandle disabled={dragDisabled} title="끌어서 순서·그룹 변경" />
                    <div
                      className="staff-admin-avatar"
                      style={it.photoUrl ? { backgroundImage: `url("${it.photoUrl}")` } : undefined}
                      aria-hidden="true"
                    >
                      {!it.photoUrl && it.name.slice(0, 1)}
                    </div>
                    <button type="button" className="staff-admin-main" onClick={() => setForm({ mode: "edit", id: it.id })} disabled={form !== null || busy}>
                      <span className="staff-admin-name">
                        {it.name}
                        {it.role && <span className="staff-admin-role">{it.role}</span>}
                      </span>
                      {it.area && <span className="staff-admin-area">{it.area}</span>}
                    </button>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => void remove(it)} disabled={form !== null || busy}>삭제</button>
                  </div>
                );
              })}
              {addingHere && formFor(g.name)}
              {!addingHere && (
                <button type="button" className="staff-admin-add" onClick={() => setForm({ mode: "new", group: g.name })} disabled={form !== null || busy}>
                  + {g.name ? `${g.name}에 추가` : hasGroups ? "그룹 없이 추가" : "사람 추가"}
                </button>
              )}
            </div>
          </section>
        );
      })}

      {form?.mode === "new" && form.group && !groupNames.includes(form.group) && (
        <section className="staff-admin-group">
          <header className="staff-admin-group-head">
            <strong className="staff-admin-group-name">{form.group}</strong>
            <span className="staff-admin-group-count">새 그룹</span>
          </header>
          {formFor(form.group)}
        </section>
      )}

      {hasGroups && ordered.length > 1 && (
        <p className="staff-admin-hint">행을 끌어 순서를 바꾸고, 다른 그룹 위에 놓으면 그 그룹으로 옮겨집니다. 이름을 누르면 수정할 수 있습니다.</p>
      )}
    </div>
  );
}

function StaffFormCard({
  initial,
  groupNames,
  saving,
  isNew,
  onCancel,
  onSave,
}: {
  initial: StaffWriteInput;
  groupNames: string[];
  saving: boolean;
  isNew: boolean;
  onCancel: () => void;
  onSave: (draft: StaffWriteInput) => void | Promise<void>;
}) {
  const [draft, setDraft] = useState<StaffWriteInput>(initial);
  const [showContact, setShowContact] = useState(!!(initial.phone || initial.email));
  const groupOptions = initial.groupName && !groupNames.includes(initial.groupName) ? [...groupNames, initial.groupName] : groupNames;
  const set = (patch: Partial<StaffWriteInput>) => setDraft((d) => ({ ...d, ...patch }));

  function submit() {
    if (saving || !draft.name.trim()) return;
    const t = (v: string | null | undefined) => (v ?? "").trim() || null;
    void onSave({
      name: draft.name.trim(),
      groupName: t(draft.groupName),
      role: t(draft.role),
      area: t(draft.area),
      photoUrl: t(draft.photoUrl),
      phone: t(draft.phone),
      email: t(draft.email),
      sortOrder: Number(draft.sortOrder) || 0,
    });
  }

  return (
    <div className="admin-banner-card editing" onKeyDown={enterEscHandler(submit, onCancel)}>
      <div className="form-grid">
        <div className="form-row">
          <label>이름 <RequiredMark /></label>
          <input autoFocus value={draft.name} onChange={(e) => set({ name: e.target.value })} placeholder="홍길동" />
        </div>
        <div className="form-row">
          <label>직책</label>
          <input value={draft.role ?? ""} onChange={(e) => set({ role: e.target.value })} placeholder="부목사" />
        </div>
        <div className="form-row">
          <label>담당 사역</label>
          <input value={draft.area ?? ""} onChange={(e) => set({ area: e.target.value })} placeholder="청년부" />
        </div>
        {groupOptions.length > 0 && (
          <div className="form-row">
            <label>그룹</label>
            <select value={draft.groupName ?? ""} onChange={(e) => set({ groupName: e.target.value || null })}>
              {groupOptions.map((g) => <option key={g} value={g}>{g}</option>)}
              <option value="">그룹 없음</option>
            </select>
          </div>
        )}
        <PhotoUploadField label="사진" value={draft.photoUrl ?? null} onChange={(url) => set({ photoUrl: url ?? "" })} />
        {showContact ? (
          <>
            <div className="form-row">
              <label>연락처</label>
              <input value={draft.phone ?? ""} onChange={(e) => set({ phone: e.target.value })} placeholder="010-1234-5678" />
            </div>
            <div className="form-row">
              <label>이메일</label>
              <input type="email" value={draft.email ?? ""} onChange={(e) => set({ email: e.target.value })} placeholder="name@church.org" />
            </div>
          </>
        ) : (
          <div className="form-row full">
            <button type="button" className="btn btn-ghost btn-sm" style={{ alignSelf: "flex-start" }} onClick={() => setShowContact(true)}>+ 연락처·이메일 입력</button>
          </div>
        )}
      </div>
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 12 }}>
        <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={saving}>취소</button>
        <MissingHint fields={[["이름", !draft.name.trim()]]} />
        <button type="button" className="btn btn-primary" onClick={submit} disabled={saving || !draft.name.trim()}>
          {saving ? "저장 중..." : isNew ? "추가" : "저장"}
        </button>
      </div>
    </div>
  );
}
