"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ApiError,
  onchurchVisitation,
  onchurchChurchSaint,
  type Visitation,
  type VisitationWriteInput,
  type VisitationType,
  type ChurchSaint,
} from "@/lib/api-client";
import { Pager, PageSizeSelect } from "@/components/admin-pager";
import { SmDetailList, SmDrawer, SmSearch } from "./sm-ui";

type Status = "idle" | "loading" | "saving" | "deleting";

// 저장 전에는 대상 성도가 비어있을 수 있으므로 saintId는 null 허용(저장 시 검증).
type Draft = Omit<VisitationWriteInput, "saintId"> & { saintId: number | null };

const EMPTY_DRAFT: Draft = {
  saintId: null,
  saintName: "",
  participants: null,
  minister: "",
  type: "",
  date: "",
  content: null,
};

// 숫자만 입력하면 YYYY-MM-DD 형태로 하이픈을 자동 삽입한다.
function formatDateInput(v: string): string {
  const d = v.replace(/[^0-9]/g, "").slice(0, 8);
  if (d.length <= 4) return d;
  if (d.length <= 6) return `${d.slice(0, 4)}-${d.slice(4)}`;
  return `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}`;
}

function isValidDate(v: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v.trim());
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const dt = new Date(year, month - 1, day);
  return dt.getFullYear() === year && dt.getMonth() === month - 1 && dt.getDate() === day;
}

// 심방 종류 추가·삭제 관리 패널.
function TypeManager({
  types,
  onChanged,
}: {
  types: VisitationType[];
  onChanged: () => void;
}) {
  const [name, setName] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [errMsg, setErrMsg] = useState("");

  async function add() {
    const v = name.trim();
    if (!v) return;
    setStatus("saving");
    setErrMsg("");
    try {
      await onchurchVisitation.createType(v);
      setName("");
      onChanged();
    } catch (err) {
      setErrMsg(err instanceof ApiError ? err.message : "추가에 실패했습니다.");
    } finally {
      setStatus("idle");
    }
  }

  async function remove(id: number) {
    setStatus("deleting");
    setErrMsg("");
    try {
      await onchurchVisitation.removeType(id);
      onChanged();
    } catch (err) {
      setErrMsg(err instanceof ApiError ? err.message : "삭제에 실패했습니다.");
    } finally {
      setStatus("idle");
    }
  }

  return (
    <div className="sm-panel">
      <h4>심방 종류</h4>
      <p>대심방·병문안처럼 기록할 때 고르는 종류입니다.</p>
      {errMsg && <div className="phone-msg phone-msg-error" style={{ marginBottom: 10 }}>{errMsg}</div>}
      <div className="sm-chips">
        {types.length === 0 ? (
          <span className="sm-hint">아직 종류가 없습니다.</span>
        ) : (
          types.map((t) => (
            <span key={t.id} className="sm-chip">
              {t.name}
              <button type="button" aria-label={`${t.name} 종류 삭제`} onClick={() => remove(t.id)} disabled={status === "deleting"}>×</button>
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
          placeholder="새 종류 이름 (예: 구역심방)"
          aria-label="새 심방 종류"
          maxLength={40}
        />
        <button type="button" className="btn btn-secondary" onClick={add} disabled={status === "saving" || !name.trim()}>
          {status === "saving" ? "추가 중..." : "종류 추가"}
        </button>
      </div>
    </div>
  );
}

export function VisitationsEditor({
  focusId = null,
  onFocusConsumed,
  onBackToOrigin,
}: {
  focusId?: number | null;
  onFocusConsumed?: () => void;
  onBackToOrigin?: () => void;
} = {}) {
  const [visitations, setVisitations] = useState<Visitation[]>([]);
  const [types, setTypes] = useState<VisitationType[]>([]);
  const [saints, setSaints] = useState<ChurchSaint[]>([]);
  const [editing, setEditing] = useState<number | null>(null);
  const [detailId, setDetailId] = useState<number | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [status, setStatus] = useState<Status>("loading");
  const [errMsg, setErrMsg] = useState("");
  const [query, setQuery] = useState("");
  const [showTypes, setShowTypes] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  // 성도 상세에서 넘어온 심방 상세인지 — '뒤로'를 성도 상세로 보낼지 판단.
  const [arrivedFromSaint, setArrivedFromSaint] = useState(false);

  useEffect(() => {
    void load();
  }, []);

  // 성도 상세에서 넘어온 경우 해당 심방 상세를 바로 연다(한 번만 소비).
  useEffect(() => {
    if (focusId == null) return;
    setDetailId(focusId);
    setEditing(null);
    setArrivedFromSaint(true);
    onFocusConsumed?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusId]);

  async function load() {
    setStatus("loading");
    setErrMsg("");
    try {
      const [v, t, s] = await Promise.all([
        onchurchVisitation.listMine(),
        onchurchVisitation.listTypes(),
        onchurchChurchSaint.listMine(),
      ]);
      setVisitations(v);
      setTypes(t);
      setSaints(s);
    } catch (err) {
      setErrMsg(err instanceof ApiError ? err.message : "심방 기록을 불러오지 못했습니다.");
    } finally {
      setStatus("idle");
    }
  }

  async function reloadTypes() {
    try {
      setTypes(await onchurchVisitation.listTypes());
    } catch {
      /* noop */
    }
  }

  function startNew() {
    setDetailId(null);
    setEditing(0);
    setErrMsg("");
    setArrivedFromSaint(false);
    setDraft({ ...EMPTY_DRAFT, type: types[0]?.name ?? "" });
  }

  function openDetail(v: Visitation) {
    setDetailId(v.id);
    setEditing(null);
    setErrMsg("");
    setArrivedFromSaint(false);
  }

  function startEdit(v: Visitation) {
    setEditing(v.id);
    setErrMsg("");
    setDraft({
      saintId: v.saintId,
      saintName: v.saintName,
      participants: v.participants,
      minister: v.minister,
      type: v.type,
      date: v.date,
      content: v.content,
    });
  }

  function cancel() {
    setEditing(null);
    setDraft(EMPTY_DRAFT);
    setErrMsg("");
  }

  async function save() {
    if (draft.saintId == null) {
      setErrMsg("심방 대상 성도를 성도명부에서 선택해주세요.");
      return;
    }
    if (!draft.minister.trim()) {
      setErrMsg("교역자를 입력해주세요.");
      return;
    }
    if (!draft.type.trim()) {
      setErrMsg("심방 종류를 선택해주세요.");
      return;
    }
    if (!isValidDate(draft.date)) {
      setErrMsg("날짜 형식이 올바르지 않습니다. 예) 2026-06-27");
      return;
    }
    setStatus("saving");
    setErrMsg("");
    try {
      const payload: VisitationWriteInput = {
        saintId: draft.saintId,
        saintName: draft.saintName.trim(),
        participants: draft.participants?.trim() || null,
        minister: draft.minister.trim(),
        type: draft.type.trim(),
        date: draft.date.trim(),
        content: draft.content?.trim() || null,
      };
      if (editing === 0 || editing === null) {
        await onchurchVisitation.create(payload);
        setDetailId(null);
      } else {
        await onchurchVisitation.update(editing, payload);
        setDetailId(editing); // 수정 후에는 해당 심방 상세로 복귀
      }
      await load();
      setEditing(null);
      setDraft(EMPTY_DRAFT);
    } catch (err) {
      setErrMsg(err instanceof ApiError ? err.message : "저장에 실패했습니다.");
      setStatus("idle");
    }
  }

  async function remove(v: Visitation) {
    if (!confirm(`'${v.saintName}' 성도의 ${v.date} 심방 기록을 삭제할까요?`)) return;
    setStatus("deleting");
    setErrMsg("");
    try {
      await onchurchVisitation.remove(v.id);
      if (detailId === v.id) setDetailId(null);
      await load();
    } catch (err) {
      setErrMsg(err instanceof ApiError ? err.message : "삭제에 실패했습니다.");
      setStatus("idle");
    }
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return visitations;
    return visitations.filter(
      (v) =>
        v.saintName.toLowerCase().includes(q) ||
        v.minister.toLowerCase().includes(q) ||
        v.type.toLowerCase().includes(q) ||
        (v.content ?? "").toLowerCase().includes(q),
    );
  }, [visitations, query]);

  // 편집 중인 기록의 종류가 목록에서 삭제됐어도 select에서 보이도록 보강.
  const typeOptions = useMemo(() => {
    const names = types.map((t) => t.name);
    if (draft.type && !names.includes(draft.type)) return [draft.type, ...names];
    return names;
  }, [types, draft.type]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const pageItems = filtered.slice((page - 1) * pageSize, page * pageSize);
  useEffect(() => { setPage(1); }, [query, pageSize]);
  useEffect(() => { if (page > pageCount) setPage(pageCount); }, [page, pageCount]);

  const busy = status === "saving" || status === "deleting";
  const detailVisit = detailId != null ? visitations.find((v) => v.id === detailId) ?? null : null;

  const drawerOpen = editing !== null || (detailVisit !== null && editing === null);
  const closeDrawer = () => {
    if (editing !== null) cancel();
    setDetailId(null);
    setArrivedFromSaint(false);
  };
  const backToSaint = arrivedFromSaint && onBackToOrigin && editing === null ? { label: "성도", onClick: () => onBackToOrigin() } : null;

  return (
    <section className="admin-section sm">
      <div className="admin-section-head">
        <div className="admin-section-eyebrow">VISITATION</div>
        <h2>심방 관리</h2>
        <p>심방한 날과 내용을 남겨 두면 성도 명부의 각 성도 화면에서도 함께 볼 수 있습니다.</p>
      </div>

      <div className="admin-section-body">
        {errMsg && editing === null && <div className="phone-msg phone-msg-error">{errMsg}</div>}

        <div className="sm-toolbar">
          <SmSearch value={query} onChange={setQuery} placeholder="성도·교역자·내용으로 찾기" />
          <div className="sm-toolbar-end">
            <span className="sm-total">전체 <b>{visitations.length}</b>건</span>
            <button type="button" className="btn btn-ghost" onClick={() => setShowTypes((v) => !v)} aria-expanded={showTypes}>
              종류 관리
            </button>
            <button type="button" className="btn btn-primary" onClick={startNew}>
              + 심방 기록
            </button>
          </div>
        </div>

        {showTypes && <TypeManager types={types} onChanged={reloadTypes} />}

        {status === "loading" ? (
          <p className="sm-loading">불러오는 중...</p>
        ) : visitations.length === 0 ? (
          <div className="sm-empty">
            아직 심방 기록이 없습니다.
            <div><button type="button" className="btn btn-primary" onClick={startNew}>+ 첫 심방 기록하기</button></div>
          </div>
        ) : filtered.length === 0 ? (
          <div className="sm-empty">찾는 기록이 없습니다.</div>
        ) : (
          <>
            <div className="sm-table-wrap">
              <table className="sm-table">
                <thead>
                  <tr>
                    <th>날짜</th>
                    <th>성도</th>
                    <th>종류</th>
                    <th className="opt">교역자</th>
                    <th className="opt">내용</th>
                  </tr>
                </thead>
                <tbody>
                  {pageItems.map((v) => (
                    <tr key={v.id} className="click" onClick={() => openDetail(v)}>
                      <td className="num">{v.date}</td>
                      <td>
                        <button type="button" className="sm-name" onClick={(e) => { e.stopPropagation(); openDetail(v); }}>
                          {v.saintName}
                        </button>
                      </td>
                      <td><span className="sm-pill">{v.type}</span></td>
                      <td className="opt">{v.minister}</td>
                      <td className="opt clip">{v.content?.split("\n")[0] || <span className="dim">—</span>}</td>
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
        title={editing !== null ? (editing > 0 ? "심방 기록 수정" : "새 심방 기록") : detailVisit ? `${detailVisit.saintName} 심방` : ""}
        onClose={closeDrawer}
        back={backToSaint}
        footer={
          editing !== null ? (
            <>
              <button type="button" className="btn btn-ghost" onClick={closeDrawer} disabled={status === "saving"}>닫기</button>
              <button type="button" className="btn btn-primary" onClick={save} disabled={status === "saving"}>
                {status === "saving" ? "저장 중..." : editing > 0 ? "저장" : "등록"}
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
                <label>심방 대상 성도 <span className="required-mark" aria-hidden="true">*</span></label>
                <select
                  value={draft.saintId ?? ""}
                  onChange={(e) => {
                    const id = e.target.value ? Number(e.target.value) : null;
                    const picked = saints.find((s) => s.id === id);
                    setDraft({ ...draft, saintId: id, saintName: picked ? picked.name : "" });
                  }}
                >
                  <option value="">성도명부에서 선택</option>
                  {saints.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                      {s.position ? ` (${s.position})` : ""}
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-row">
                <label>참여 성도</label>
                <input
                  value={draft.participants ?? ""}
                  onChange={(e) => setDraft({ ...draft, participants: e.target.value })}
                  placeholder="심방에 참여한 성도 (예: 홍길동, 김영희)"
                />
              </div>
              <div className="form-row">
                <label>날짜 <span className="required-mark" aria-hidden="true">*</span></label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={draft.date}
                  onChange={(e) => setDraft({ ...draft, date: formatDateInput(e.target.value) })}
                  placeholder="YYYY-MM-DD"
                  maxLength={10}
                />
              </div>
              <div className="form-row">
                <label>교역자 <span className="required-mark" aria-hidden="true">*</span></label>
                <input
                  value={draft.minister}
                  onChange={(e) => setDraft({ ...draft, minister: e.target.value })}
                  placeholder="김목사"
                />
              </div>
              <div className="form-row">
                <label>심방 종류 <span className="required-mark" aria-hidden="true">*</span></label>
                <select value={draft.type} onChange={(e) => setDraft({ ...draft, type: e.target.value })}>
                  <option value="">선택</option>
                  {typeOptions.map((name) => (
                    <option key={name} value={name}>{name}</option>
                  ))}
                </select>
              </div>
              <div className="form-row full">
                <label>내용</label>
                <textarea
                  value={draft.content ?? ""}
                  onChange={(e) => setDraft({ ...draft, content: e.target.value })}
                  placeholder="심방 내용을 기록하세요."
                  rows={5}
                />
              </div>
            </div>
          </div>
        ) : detailVisit ? (
          <div>
            <div className="sm-profile-tags" style={{ marginBottom: 6 }}>
              <span className="sm-pill navy">{detailVisit.type}</span>
            </div>
            <section className="sm-sec" style={{ marginTop: 14 }}>
              <SmDetailList
                items={[
                  { label: "날짜", value: detailVisit.date },
                  { label: "심방 대상", value: detailVisit.saintName },
                  { label: "교역자", value: detailVisit.minister },
                  { label: "함께한 성도", value: detailVisit.participants },
                ]}
              />
            </section>
            <section className="sm-sec">
              <h5 className="sm-sec-title">내용</h5>
              {detailVisit.content ? (
                <p style={{ margin: 0, fontSize: 15, lineHeight: 1.75, whiteSpace: "pre-wrap", color: "var(--ink)" }}>{detailVisit.content}</p>
              ) : (
                <p className="sm-hint">적은 내용이 없습니다.</p>
              )}
            </section>
            <div className="sm-profile-actions" style={{ marginTop: 28 }}>
              <button type="button" className="btn btn-ghost" onClick={() => remove(detailVisit)} disabled={busy} style={{ color: "#c2410c" }}>삭제</button>
              <button type="button" className="btn btn-primary" onClick={() => startEdit(detailVisit)} disabled={busy}>수정</button>
            </div>
          </div>
        ) : null}
      </SmDrawer>
    </section>
  );
}
