"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ApiError,
  onchurchChurchSaint,
  onchurchVisitation,
  uploadImages,
  type ChurchSaint,
  type ChurchSaintWriteInput,
  type SaintGender,
  type SaintRelation,
  type SaintPrayer,
  type SaintTag,
  type Visitation,
} from "@/lib/api-client";
import { Pager, PageSizeSelect } from "@/components/admin-pager";
import { MissingHint } from "@/components/admin/missing-hint";
import { SmAvatar, SmDetailList, SmDrawer, SmSearch } from "./sm-ui";

type Status = "idle" | "loading" | "saving" | "deleting";

const POSITIONS = ["목사", "부목사", "강도사", "전도사", "장로", "권사", "안수집사", "집사", "성도"];
const FAITH_LEVELS = ["등록", "학습", "세례", "입교", "유아세례", "어린이세례"];
const RELATION_TYPES = ["배우자", "부모", "자녀", "형제자매", "조부모", "손자녀", "친척", "기타"];

const GENDER_LABEL: Record<SaintGender, string> = { male: "남", female: "여" };

const EMPTY_SAINT: ChurchSaintWriteInput = {
  name: "",
  photoUrl: null,
  birthDate: null,
  gender: null,
  phone: null,
  email: null,
  address: null,
  position: null,
  ordinationDate: null,
  faithLevel: null,
  tagIds: [],
};

// 한국 전화번호 형식으로 자동 정리(숫자만 추출 후 하이픈 삽입).
function formatPhone(v: string): string {
  const d = v.replace(/[^0-9]/g, "").slice(0, 11);
  if (d.startsWith("02")) {
    if (d.length <= 2) return d;
    if (d.length <= 5) return `${d.slice(0, 2)}-${d.slice(2)}`;
    if (d.length <= 9) return `${d.slice(0, 2)}-${d.slice(2, 5)}-${d.slice(5)}`;
    return `${d.slice(0, 2)}-${d.slice(2, 6)}-${d.slice(6, 10)}`;
  }
  if (d.length <= 3) return d;
  if (d.length <= 7) return `${d.slice(0, 3)}-${d.slice(3)}`;
  return `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7, 11)}`;
}

function isValidPhone(v: string): boolean {
  if (!v.trim()) return true; // 선택 항목
  return /^0\d{1,2}-?\d{3,4}-?\d{4}$/.test(v.trim());
}

function isValidEmail(v: string): boolean {
  if (!v.trim()) return true; // 선택 항목
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());
}

// 숫자만 입력하면 YYYY-MM-DD 형태로 하이픈을 자동 삽입한다.
function formatDateInput(v: string): string {
  const d = v.replace(/[^0-9]/g, "").slice(0, 8);
  if (d.length <= 4) return d;
  if (d.length <= 6) return `${d.slice(0, 4)}-${d.slice(4)}`;
  return `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}`;
}

function isValidDate(v: string): boolean {
  if (!v.trim()) return true; // 선택 항목
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v.trim());
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const dt = new Date(year, month - 1, day);
  return dt.getFullYear() === year && dt.getMonth() === month - 1 && dt.getDate() === day;
}

function PhotoUploadField({
  value,
  onChange,
}: {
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
      <label>사진</label>
      <div className="sm-photo">
        <SmAvatar url={value} name="+" size={72} />
        <div className="sm-photo-actions">
          <input ref={fileRef} type="file" accept="image/*" onChange={onPick} hidden />
          <div className="sm-row-inline">
            <button type="button" className="btn btn-secondary" onClick={() => fileRef.current?.click()} disabled={uploading}>
              {uploading ? "올리는 중..." : value ? "사진 바꾸기" : "사진 올리기"}
            </button>
            {value && (
              <button type="button" className="btn btn-ghost" onClick={() => onChange(null)} disabled={uploading}>
                지우기
              </button>
            )}
          </div>
          <span className="sm-hint">JPG·PNG, 32MB까지</span>
          {errMsg && <span className="phone-msg phone-msg-error">{errMsg}</span>}
        </div>
      </div>
    </div>
  );
}

const SaintAvatar = SmAvatar;

// 편집 중인 성도의 가족관계 관리.
function RelationsEditor({ saint, others }: { saint: ChurchSaint; others: ChurchSaint[] }) {
  const [relations, setRelations] = useState<SaintRelation[]>([]);
  const [status, setStatus] = useState<Status>("loading");
  const [errMsg, setErrMsg] = useState("");
  const [targetId, setTargetId] = useState<string>("");
  const [relType, setRelType] = useState<string>(RELATION_TYPES[0]);

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saint.id]);

  async function load() {
    setStatus("loading");
    setErrMsg("");
    try {
      setRelations(await onchurchChurchSaint.listRelations(saint.id));
    } catch (err) {
      setErrMsg(err instanceof ApiError ? err.message : "가족관계를 불러오지 못했습니다.");
    } finally {
      setStatus("idle");
    }
  }

  async function add() {
    if (!targetId) {
      setErrMsg("가족으로 연결할 성도를 선택해주세요.");
      return;
    }
    setStatus("saving");
    setErrMsg("");
    try {
      await onchurchChurchSaint.addRelation(saint.id, Number(targetId), relType);
      setTargetId("");
      setRelType(RELATION_TYPES[0]);
      await load();
    } catch (err) {
      setErrMsg(err instanceof ApiError ? err.message : "가족관계 추가에 실패했습니다.");
      setStatus("idle");
    }
  }

  async function remove(relationId: number) {
    setStatus("deleting");
    setErrMsg("");
    try {
      await onchurchChurchSaint.removeRelation(relationId);
      await load();
    } catch (err) {
      setErrMsg(err instanceof ApiError ? err.message : "삭제에 실패했습니다.");
      setStatus("idle");
    }
  }

  const linkedIds = new Set(relations.map((r) => r.relatedSaintId));
  const selectable = others.filter((o) => o.id !== saint.id && !linkedIds.has(o.id));

  return (
    <section className="sm-sec">
      <h5 className="sm-sec-title">가족관계</h5>
      {errMsg && <div className="phone-msg phone-msg-error" style={{ marginBottom: 10 }}>{errMsg}</div>}

      {status === "loading" ? (
        <p className="sm-hint">불러오는 중...</p>
      ) : relations.length === 0 ? (
        <p className="sm-hint" style={{ marginBottom: 12 }}>아직 연결된 가족이 없습니다.</p>
      ) : (
        <div className="sm-items" style={{ marginBottom: 12 }}>
          {relations.map((r) => (
            <div key={r.id} className="sm-item">
              <SaintAvatar url={r.relatedSaintPhotoUrl} name={r.relatedSaintName} size={32} />
              <span className="sm-item-main">
                <b>{r.relatedSaintName}</b> <span className="sm-hint">{r.relation}</span>
              </span>
              <button type="button" className="btn btn-ghost" onClick={() => remove(r.id)} disabled={status === "deleting"}>
                연결 해제
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="sm-row-inline">
        <select className="sm-input" value={targetId} onChange={(e) => setTargetId(e.target.value)} aria-label="가족으로 연결할 성도">
          <option value="">가족으로 연결할 성도</option>
          {selectable.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
              {o.position ? ` (${o.position})` : ""}
            </option>
          ))}
        </select>
        <select className="sm-input" value={relType} onChange={(e) => setRelType(e.target.value)} aria-label="관계" style={{ flex: "0 0 110px" }}>
          {RELATION_TYPES.map((t) => (
            <option key={t} value={t}>{t}</option>
          ))}
        </select>
        <button type="button" className="btn btn-secondary" onClick={add} disabled={status === "saving" || !targetId}>
          {status === "saving" ? "연결 중..." : "연결"}
        </button>
      </div>
      {selectable.length === 0 && others.length > 0 && <p className="sm-note">연결할 수 있는 다른 성도가 없습니다.</p>}
    </section>
  );
}

function SaintDetail({
  saint,
  onEdit,
  onRemove,
  onBack,
  onOpenSaint,
  onOpenVisitation,
  busy,
}: {
  saint: ChurchSaint;
  onEdit: () => void;
  onRemove: () => void;
  onBack: () => void;
  onOpenSaint: (saintId: number) => void;
  onOpenVisitation: (visitationId: number) => void;
  busy: boolean;
}) {
  const [relations, setRelations] = useState<SaintRelation[]>([]);
  const [loadingRel, setLoadingRel] = useState(true);
  const [visitations, setVisitations] = useState<Visitation[]>([]);
  const [loadingVisit, setLoadingVisit] = useState(true);
  const [prayers, setPrayers] = useState<SaintPrayer[]>([]);
  const [loadingPrayer, setLoadingPrayer] = useState(true);
  const [prayerInput, setPrayerInput] = useState("");
  const [prayerBusy, setPrayerBusy] = useState(false);
  const [memoText, setMemoText] = useState(saint.memo ?? "");
  const [memoSaving, setMemoSaving] = useState(false);
  const [memoSaved, setMemoSaved] = useState(false);
  const [tab, setTab] = useState<"visitation" | "prayer" | "memo">("visitation");

  useEffect(() => {
    let cancelled = false;
    setMemoText(saint.memo ?? "");
    setMemoSaved(false);
    (async () => {
      setLoadingRel(true);
      try {
        const rel = await onchurchChurchSaint.listRelations(saint.id);
        if (!cancelled) setRelations(rel);
      } catch {
        if (!cancelled) setRelations([]);
      } finally {
        if (!cancelled) setLoadingRel(false);
      }
    })();
    (async () => {
      setLoadingVisit(true);
      try {
        const v = await onchurchVisitation.listBySaint(saint.id);
        if (!cancelled) setVisitations(v);
      } catch {
        if (!cancelled) setVisitations([]);
      } finally {
        if (!cancelled) setLoadingVisit(false);
      }
    })();
    void loadPrayers(cancelled);
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saint.id]);

  async function loadPrayers(cancelled = false) {
    setLoadingPrayer(true);
    try {
      const p = await onchurchChurchSaint.listPrayers(saint.id);
      if (!cancelled) setPrayers(p);
    } catch {
      if (!cancelled) setPrayers([]);
    } finally {
      if (!cancelled) setLoadingPrayer(false);
    }
  }

  async function addPrayer() {
    const content = prayerInput.trim();
    if (!content) return;
    setPrayerBusy(true);
    try {
      await onchurchChurchSaint.addPrayer(saint.id, content);
      setPrayerInput("");
      await loadPrayers();
    } catch {
      /* noop */
    } finally {
      setPrayerBusy(false);
    }
  }

  async function removePrayer(prayerId: number) {
    setPrayerBusy(true);
    try {
      await onchurchChurchSaint.removePrayer(prayerId);
      await loadPrayers();
    } catch {
      /* noop */
    } finally {
      setPrayerBusy(false);
    }
  }

  async function saveMemo() {
    setMemoSaving(true);
    setMemoSaved(false);
    try {
      await onchurchChurchSaint.updateMemo(saint.id, memoText.trim() || null);
      setMemoSaved(true);
    } catch {
      /* noop */
    } finally {
      setMemoSaving(false);
    }
  }

  void onBack;
  return (
    <div>
      <div className="sm-profile">
        <SaintAvatar url={saint.photoUrl} name={saint.name} size={68} />
        <div style={{ minWidth: 0 }}>
          <h4>{saint.name}</h4>
          {(saint.position || saint.tags.length > 0) && (
            <div className="sm-profile-tags">
              {saint.position && <span className="sm-pill navy">{saint.position}</span>}
              {saint.tags.map((t) => (
                <span key={t.id} className="sm-pill">{t.name}</span>
              ))}
            </div>
          )}
        </div>
      </div>
      <div className="sm-profile-actions">
        {saint.phone && (
          <a className="btn btn-secondary" href={`tel:${saint.phone}`}>전화하기</a>
        )}
        <button type="button" className="btn btn-primary" onClick={onEdit} disabled={busy}>정보 수정</button>
      </div>

      <section className="sm-sec">
        <h5 className="sm-sec-title">기본 정보</h5>
        <SmDetailList
          items={[
            { label: "연락처", value: saint.phone },
            { label: "생년월일", value: saint.birthDate },
            { label: "성별", value: saint.gender ? GENDER_LABEL[saint.gender] : null },
            { label: "신급", value: saint.faithLevel },
            { label: "임직일", value: saint.ordinationDate },
            { label: "이메일", value: saint.email },
            { label: "주소", value: saint.address },
          ]}
        />
      </section>

      <section className="sm-sec">
        <h5 className="sm-sec-title">가족관계</h5>
        {loadingRel ? (
          <p className="sm-hint">불러오는 중...</p>
        ) : relations.length === 0 ? (
          <p className="sm-hint">아직 연결된 가족이 없습니다. ‘정보 수정’에서 연결할 수 있습니다.</p>
        ) : (
          <div className="sm-items">
            {relations.map((r) => (
              <button key={r.id} type="button" className="sm-item" onClick={() => onOpenSaint(r.relatedSaintId)}>
                <SaintAvatar url={r.relatedSaintPhotoUrl} name={r.relatedSaintName} size={32} />
                <span className="sm-item-main">
                  <b>{r.relatedSaintName}</b> <span className="sm-hint">{r.relation}</span>
                </span>
                <span className="sm-item-meta" aria-hidden="true">›</span>
              </button>
            ))}
          </div>
        )}
      </section>

      <section className="sm-sec">
        <div className="sm-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={tab === "visitation"} className={`sm-tab ${tab === "visitation" ? "active" : ""}`} onClick={() => setTab("visitation")}>
            심방 {visitations.length > 0 ? visitations.length : ""}
          </button>
          <button type="button" role="tab" aria-selected={tab === "prayer"} className={`sm-tab ${tab === "prayer" ? "active" : ""}`} onClick={() => setTab("prayer")}>
            기도제목 {prayers.length > 0 ? prayers.length : ""}
          </button>
          <button type="button" role="tab" aria-selected={tab === "memo"} className={`sm-tab ${tab === "memo" ? "active" : ""}`} onClick={() => setTab("memo")}>
            메모
          </button>
        </div>

        {tab === "visitation" && (
          loadingVisit ? (
            <p className="sm-hint">불러오는 중...</p>
          ) : visitations.length === 0 ? (
            <p className="sm-hint">아직 심방 기록이 없습니다.</p>
          ) : (
            <div className="sm-items">
              {visitations.map((v) => (
                <button key={v.id} type="button" className="sm-item" onClick={() => onOpenVisitation(v.id)}>
                  <span className="sm-item-main">
                    <b>{v.type}</b> <span className="sm-hint">{v.minister}</span>
                  </span>
                  <span className="sm-item-meta">{v.date} ›</span>
                </button>
              ))}
            </div>
          )
        )}

        {tab === "prayer" && (
          <div>
            <div className="sm-row-inline" style={{ marginBottom: 12 }}>
              <input
                className="sm-input"
                value={prayerInput}
                onChange={(e) => setPrayerInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void addPrayer(); } }}
                placeholder="기도제목을 적고 Enter"
                aria-label="기도제목"
                maxLength={2000}
              />
              <button type="button" className="btn btn-secondary" onClick={addPrayer} disabled={prayerBusy || !prayerInput.trim()}>
                {prayerBusy ? "추가 중..." : "추가"}
              </button>
            </div>
            {loadingPrayer ? (
              <p className="sm-hint">불러오는 중...</p>
            ) : prayers.length === 0 ? (
              <p className="sm-hint">아직 기도제목이 없습니다.</p>
            ) : (
              <div className="sm-items">
                {prayers.map((p) => (
                  <div key={p.id} className="sm-item" style={{ alignItems: "flex-start" }}>
                    <span className="sm-item-main" style={{ whiteSpace: "pre-wrap", lineHeight: 1.6 }}>{p.content}</span>
                    <span className="sm-item-meta">{p.createdAt.slice(0, 10)}</span>
                    <button type="button" className="btn btn-ghost" onClick={() => removePrayer(p.id)} disabled={prayerBusy}>삭제</button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === "memo" && (
          <div>
            <textarea
              className="sm-input"
              value={memoText}
              onChange={(e) => { setMemoText(e.target.value); setMemoSaved(false); }}
              placeholder="이 성도에 대해 기억할 내용을 남겨 두세요."
              aria-label="메모"
              rows={7}
            />
            <div className="sm-row-inline" style={{ justifyContent: "flex-end", marginTop: 10 }}>
              {memoSaved && <span className="sm-hint">저장했습니다.</span>}
              <button type="button" className="btn btn-primary" onClick={saveMemo} disabled={memoSaving}>
                {memoSaving ? "저장 중..." : "메모 저장"}
              </button>
            </div>
          </div>
        )}
      </section>

      <div style={{ marginTop: 32, paddingTop: 16, borderTop: "1px solid var(--line)" }}>
        <button type="button" className="btn btn-ghost" onClick={onRemove} disabled={busy} style={{ color: "#c2410c" }}>
          이 성도 삭제
        </button>
      </div>
    </div>
  );
}

// 성도 태그 종류 추가·삭제 관리 패널.
function TagManager({ tags, onChanged }: { tags: SaintTag[]; onChanged: () => void }) {
  const [name, setName] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [errMsg, setErrMsg] = useState("");

  async function add() {
    const v = name.trim();
    if (!v) return;
    setStatus("saving");
    setErrMsg("");
    try {
      await onchurchChurchSaint.createTag(v);
      setName("");
      onChanged();
    } catch (err) {
      setErrMsg(err instanceof ApiError ? err.message : "추가에 실패했습니다.");
    } finally {
      setStatus("idle");
    }
  }

  async function remove(id: number) {
    if (!confirm("이 태그를 삭제할까요? 성도에 연결된 태그도 함께 해제됩니다.")) return;
    setStatus("deleting");
    setErrMsg("");
    try {
      await onchurchChurchSaint.removeTag(id);
      onChanged();
    } catch (err) {
      setErrMsg(err instanceof ApiError ? err.message : "삭제에 실패했습니다.");
    } finally {
      setStatus("idle");
    }
  }

  return (
    <div className="sm-panel">
      <h4>태그</h4>
      <p>찬양대·구역처럼 성도를 묶어 볼 이름입니다. 성도 정보 수정에서 붙일 수 있습니다.</p>
      {errMsg && <div className="phone-msg phone-msg-error" style={{ marginBottom: 10 }}>{errMsg}</div>}
      <div className="sm-chips">
        {tags.length === 0 ? (
          <span className="sm-hint">아직 태그가 없습니다.</span>
        ) : (
          tags.map((t) => (
            <span key={t.id} className="sm-chip">
              {t.name}
              <button type="button" aria-label={`${t.name} 태그 삭제`} onClick={() => remove(t.id)} disabled={status === "deleting"}>×</button>
            </span>
          ))
        )}
      </div>
      <div className="sm-row-inline">
        <input
          className="sm-input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void add(); } }}
          placeholder="새 태그 이름 (예: 찬양대)"
          aria-label="새 태그 이름"
          maxLength={40}
        />
        <button type="button" className="btn btn-secondary" onClick={add} disabled={status === "saving" || !name.trim()}>
          {status === "saving" ? "추가 중..." : "태그 추가"}
        </button>
      </div>
    </div>
  );
}

export function SaintsEditor({
  focusSaintId = null,
  onFocusConsumed,
  onOpenVisitation,
}: {
  focusSaintId?: number | null;
  onFocusConsumed?: () => void;
  onOpenVisitation: (visitationId: number, saintId: number) => void;
}) {
  const [saints, setSaints] = useState<ChurchSaint[]>([]);
  const [tags, setTags] = useState<SaintTag[]>([]);
  const [editing, setEditing] = useState<number | null>(null);
  const [detailId, setDetailId] = useState<number | null>(null);
  const [draft, setDraft] = useState<ChurchSaintWriteInput>(EMPTY_SAINT);
  const [status, setStatus] = useState<Status>("loading");
  const [errMsg, setErrMsg] = useState("");
  const [query, setQuery] = useState("");
  const [posFilter, setPosFilter] = useState("");
  const [showTags, setShowTags] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  useEffect(() => {
    void load();
  }, []);

  // 심방 상세에서 '뒤로'로 돌아온 경우 해당 성도 상세를 바로 연다(한 번만 소비).
  useEffect(() => {
    if (focusSaintId == null) return;
    setDetailId(focusSaintId);
    setEditing(null);
    setErrMsg("");
    onFocusConsumed?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusSaintId]);

  async function load() {
    setStatus("loading");
    setErrMsg("");
    try {
      const [roster, tagList] = await Promise.all([
        onchurchChurchSaint.listMine(),
        onchurchChurchSaint.listTags(),
      ]);
      setSaints(roster);
      setTags(tagList);
    } catch (err) {
      setErrMsg(err instanceof ApiError ? err.message : "성도 목록을 불러오지 못했습니다.");
    } finally {
      setStatus("idle");
    }
  }

  async function reloadTags() {
    try {
      setTags(await onchurchChurchSaint.listTags());
    } catch {
      /* noop */
    }
  }

  function startNew() {
    setDetailId(null);
    setEditing(0);
    setDraft(EMPTY_SAINT);
    setErrMsg("");
  }

  function openDetail(s: ChurchSaint) {
    setDetailId(s.id);
    setEditing(null);
    setErrMsg("");
  }

  function startEdit(s: ChurchSaint) {
    setEditing(s.id);
    setErrMsg("");
    setDraft({
      name: s.name,
      photoUrl: s.photoUrl,
      birthDate: s.birthDate,
      gender: s.gender,
      phone: s.phone,
      email: s.email,
      address: s.address,
      position: s.position,
      ordinationDate: s.ordinationDate,
      faithLevel: s.faithLevel,
      tagIds: s.tags.map((t) => t.id),
    });
  }

  function cancel() {
    setEditing(null);
    setDraft(EMPTY_SAINT);
    setErrMsg("");
  }

  async function save() {
    if (!draft.name.trim()) {
      setErrMsg("이름은 필수입니다.");
      return;
    }
    if (!isValidPhone(draft.phone ?? "")) {
      setErrMsg("연락처 형식이 올바르지 않습니다. 예) 010-1234-5678");
      return;
    }
    if (!isValidEmail(draft.email ?? "")) {
      setErrMsg("이메일 형식이 올바르지 않습니다.");
      return;
    }
    if (!isValidDate(draft.birthDate ?? "")) {
      setErrMsg("생년월일 형식이 올바르지 않습니다. 예) 1990-01-15");
      return;
    }
    if (!isValidDate(draft.ordinationDate ?? "")) {
      setErrMsg("임직일 형식이 올바르지 않습니다. 예) 2015-03-20");
      return;
    }
    setStatus("saving");
    setErrMsg("");
    try {
      const payload: ChurchSaintWriteInput = {
        name: draft.name.trim(),
        photoUrl: draft.photoUrl?.trim() || null,
        birthDate: draft.birthDate || null,
        gender: draft.gender || null,
        phone: draft.phone?.trim() || null,
        email: draft.email?.trim() || null,
        address: draft.address?.trim() || null,
        position: draft.position?.trim() || null,
        ordinationDate: draft.ordinationDate || null,
        faithLevel: draft.faithLevel?.trim() || null,
        tagIds: draft.tagIds,
      };
      if (editing === 0 || editing === null) {
        const created = await onchurchChurchSaint.create(payload);
        await load();
        setEditing(created.id); // 새로 만든 성도는 편집 상태로 두어 바로 가족관계 추가 가능
        setDraft(payload);
      } else {
        await onchurchChurchSaint.update(editing, payload);
        await load();
        // 편집 완료 후 상세 보기로 복귀
        setDetailId(editing);
        setEditing(null);
      }
    } catch (err) {
      setErrMsg(err instanceof ApiError ? err.message : "저장에 실패했습니다.");
    } finally {
      setStatus("idle");
    }
  }

  async function remove(s: ChurchSaint) {
    if (!confirm(`'${s.name}' 성도를 삭제할까요? 가족관계도 함께 삭제되며 되돌릴 수 없습니다.`)) return;
    setStatus("deleting");
    setErrMsg("");
    try {
      await onchurchChurchSaint.remove(s.id);
      if (editing === s.id) setEditing(null);
      if (detailId === s.id) setDetailId(null);
      setDraft(EMPTY_SAINT);
      await load();
    } catch (err) {
      setErrMsg(err instanceof ApiError ? err.message : "삭제에 실패했습니다.");
      setStatus("idle");
    }
  }

  const positions = useMemo(() => Array.from(new Set(saints.map((s) => s.position).filter((p): p is string => !!p))), [saints]);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return saints.filter((s) => {
      if (posFilter && s.position !== posFilter) return false;
      if (!q) return true;
      return s.name.toLowerCase().includes(q) || (s.phone ?? "").includes(q) || (s.position ?? "").toLowerCase().includes(q);
    });
  }, [saints, query, posFilter]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const pageItems = filtered.slice((page - 1) * pageSize, page * pageSize);
  useEffect(() => { setPage(1); }, [query, pageSize, posFilter]);
  useEffect(() => { if (page > pageCount) setPage(pageCount); }, [page, pageCount]);

  const editingSaint = editing && editing > 0 ? saints.find((s) => s.id === editing) ?? null : null;
  const detailSaint = detailId != null ? saints.find((s) => s.id === detailId) ?? null : null;
  const busy = status === "saving" || status === "deleting";

  const drawerOpen = editing !== null || (detailSaint !== null && editing === null);
  const closeDrawer = () => {
    if (editing !== null) cancel();
    setDetailId(null);
  };

  return (
    <section className="admin-section sm">
      <div className="admin-section-head">
        <div className="admin-section-eyebrow">SAINTS</div>
        <h2>성도 명부</h2>
        <p>이름을 누르면 오른쪽에서 자세한 정보·가족·심방·기도제목을 볼 수 있습니다.</p>
      </div>

      <div className="admin-section-body">
        {errMsg && editing === null && <div className="phone-msg phone-msg-error">{errMsg}</div>}

        <div className="sm-toolbar">
          <SmSearch value={query} onChange={setQuery} placeholder="이름·연락처로 찾기" />
          {positions.length > 0 && (
            <select className="sm-input" value={posFilter} onChange={(e) => setPosFilter(e.target.value)} aria-label="직분으로 거르기">
              <option value="">모든 직분</option>
              {positions.map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
          )}
          <div className="sm-toolbar-end">
            <span className="sm-total">
              {filtered.length === saints.length ? <>전체 <b>{saints.length}</b>명</> : <><b>{filtered.length}</b>명 / {saints.length}명</>}
            </span>
            <button type="button" className="btn btn-ghost" onClick={() => setShowTags((v) => !v)} aria-expanded={showTags}>
              태그 관리
            </button>
            <button type="button" className="btn btn-primary" onClick={startNew}>
              + 성도 추가
            </button>
          </div>
        </div>

        {showTags && <TagManager tags={tags} onChanged={reloadTags} />}

        {status === "loading" ? (
          <p className="sm-loading">불러오는 중...</p>
        ) : saints.length === 0 ? (
          <div className="sm-empty">
            아직 등록된 성도가 없습니다.
            <br />
            홈페이지 회원 탭에서 가입한 회원을 바로 옮겨 올 수도 있습니다.
            <div><button type="button" className="btn btn-primary" onClick={startNew}>+ 첫 성도 등록하기</button></div>
          </div>
        ) : filtered.length === 0 ? (
          <div className="sm-empty">찾는 성도가 없습니다. 이름이나 연락처를 다시 확인해 주세요.</div>
        ) : (
          <>
            <div className="sm-table-wrap">
              <table className="sm-table">
                <thead>
                  <tr>
                    <th>이름</th>
                    <th>직분</th>
                    <th>연락처</th>
                    <th className="opt">생년월일</th>
                    <th className="opt">태그</th>
                  </tr>
                </thead>
                <tbody>
                  {pageItems.map((s) => (
                    <tr key={s.id} className="click" onClick={() => openDetail(s)}>
                      <td>
                        <div className="sm-person">
                          <SaintAvatar url={s.photoUrl} name={s.name} size={38} />
                          <button type="button" className="sm-name" onClick={(e) => { e.stopPropagation(); openDetail(s); }}>
                            {s.name}
                          </button>
                        </div>
                      </td>
                      <td>{s.position ?? <span className="dim">—</span>}</td>
                      <td className="num">{s.phone ?? <span className="dim">—</span>}</td>
                      <td className="num opt">{s.birthDate ?? <span className="dim">—</span>}</td>
                      <td className="opt clip">{s.tags.length > 0 ? s.tags.map((t) => t.name).join(", ") : <span className="dim">—</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="sm-foot">
              <PageSizeSelect pageSize={pageSize} onChange={setPageSize} />
              <Pager page={page} pageCount={pageCount} onChange={setPage} />
            </div>
          </>
        )}
      </div>

      <SmDrawer
        open={drawerOpen}
        title={editing !== null ? (editingSaint ? "정보 수정" : "새 성도 등록") : detailSaint?.name ?? ""}
        onClose={closeDrawer}
        back={editingSaint ? { label: "취소", onClick: () => { setDetailId(editingSaint.id); cancel(); } } : null}
        footer={
          editing !== null ? (
            <>
              <MissingHint fields={[["이름", !draft.name.trim()]]} />
              <button type="button" className="btn btn-ghost" onClick={closeDrawer} disabled={status === "saving"}>닫기</button>
              <button type="button" className="btn btn-primary" onClick={save} disabled={status === "saving" || !draft.name.trim()}>
                {status === "saving" ? "저장 중..." : editingSaint ? "저장" : "등록"}
              </button>
            </>
          ) : null
        }
      >
        {editing !== null ? (
          <div>
            {errMsg && <div className="phone-msg phone-msg-error" style={{ marginBottom: 14 }}>{errMsg}</div>}
            <div className="form-grid">
              <div className="form-row">
                <label>이름 <span className="required-mark" aria-hidden="true">*</span></label>
                <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="홍길동" required />
              </div>
              <div className="form-row">
                <label>성별</label>
                <select value={draft.gender ?? ""} onChange={(e) => setDraft({ ...draft, gender: (e.target.value || null) as SaintGender | null })}>
                  <option value="">선택 안 함</option>
                  <option value="male">남</option>
                  <option value="female">여</option>
                </select>
              </div>
              <div className="form-row">
                <label>생년월일</label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={draft.birthDate ?? ""}
                  onChange={(e) => setDraft({ ...draft, birthDate: formatDateInput(e.target.value) || null })}
                  placeholder="YYYY-MM-DD"
                  maxLength={10}
                />
              </div>
              <div className="form-row">
                <label>연락처</label>
                <input
                  type="tel"
                  value={draft.phone ?? ""}
                  onChange={(e) => setDraft({ ...draft, phone: formatPhone(e.target.value) })}
                  placeholder="010-1234-5678"
                />
              </div>
              <div className="form-row">
                <label>이메일</label>
                <input type="email" value={draft.email ?? ""} onChange={(e) => setDraft({ ...draft, email: e.target.value })} placeholder="name@example.com" />
              </div>
              <div className="form-row">
                <label>직분</label>
                <select value={draft.position ?? ""} onChange={(e) => setDraft({ ...draft, position: e.target.value || null })}>
                  <option value="">선택 안 함</option>
                  {POSITIONS.map((p) => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
              </div>
              <div className="form-row">
                <label>임직일</label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={draft.ordinationDate ?? ""}
                  onChange={(e) => setDraft({ ...draft, ordinationDate: formatDateInput(e.target.value) || null })}
                  placeholder="YYYY-MM-DD"
                  maxLength={10}
                />
              </div>
              <div className="form-row">
                <label>신급</label>
                <select value={draft.faithLevel ?? ""} onChange={(e) => setDraft({ ...draft, faithLevel: e.target.value || null })}>
                  <option value="">선택 안 함</option>
                  {FAITH_LEVELS.map((f) => (
                    <option key={f} value={f}>{f}</option>
                  ))}
                </select>
              </div>
              <div className="form-row full">
                <label>주소</label>
                <input value={draft.address ?? ""} onChange={(e) => setDraft({ ...draft, address: e.target.value })} placeholder="서울특별시 강남구 ..." />
              </div>
              <div className="form-row full">
                <label>태그 <span className="sm-muted">(여러 개 선택)</span></label>
                {tags.length === 0 ? (
                  <span className="sm-hint">등록된 태그가 없습니다. 목록 화면의 &lsquo;태그 관리&rsquo;에서 추가하세요.</span>
                ) : (
                  <div className="sm-chipset">
                    {tags.map((t) => {
                      const on = draft.tagIds.includes(t.id);
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() =>
                            setDraft({
                              ...draft,
                              tagIds: on ? draft.tagIds.filter((id) => id !== t.id) : [...draft.tagIds, t.id],
                            })
                          }
                          className={`sm-toggle ${on ? "on" : ""}`}
                          aria-pressed={on}
                        >
                          {on ? "✓ " : ""}{t.name}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
              <PhotoUploadField value={draft.photoUrl} onChange={(url) => setDraft({ ...draft, photoUrl: url })} />
            </div>
            {editingSaint ? (
              <RelationsEditor saint={editingSaint} others={saints} />
            ) : (
              <p className="sm-note">등록하고 나면 가족을 연결할 수 있습니다.</p>
            )}
          </div>
        ) : detailSaint ? (
          <SaintDetail
            saint={detailSaint}
            onEdit={() => startEdit(detailSaint)}
            onRemove={() => remove(detailSaint)}
            onBack={() => setDetailId(null)}
            onOpenSaint={(id) => { setDetailId(id); setEditing(null); setErrMsg(""); }}
            onOpenVisitation={(vid) => onOpenVisitation(vid, detailSaint.id)}
            busy={busy}
          />
        ) : null}
      </SmDrawer>
    </section>
  );
}
