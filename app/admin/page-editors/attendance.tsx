"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ApiError,
  onchurchAttendance,
  onchurchChurchSaint,
  onchurchWorshipService,
  type AttendanceSession,
  type ChurchSaint,
  type WorshipServiceItem,
} from "@/lib/api-client";
import { Pager, PageSizeSelect } from "@/components/admin-pager";
import { SmAvatar, SmDrawer, SmSearch } from "./sm-ui";

function todayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

const Avatar = SmAvatar;

function HistoryView({ saints, canEdit, onEdit }: { saints: ChurchSaint[]; canEdit: (s: AttendanceSession) => boolean; onEdit: (s: AttendanceSession) => void }) {
  const [sessions, setSessions] = useState<AttendanceSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [errMsg, setErrMsg] = useState("");
  const [opened, setOpened] = useState<AttendanceSession | null>(null);
  const [attendees, setAttendees] = useState<number[] | null>(null);
  const [rosterTab, setRosterTab] = useState<"present" | "absent">("present");

  async function open(s: AttendanceSession) {
    setOpened(s);
    setAttendees(null);
    setRosterTab("present");
    try {
      setAttendees(await onchurchAttendance.getSession(s.date, s.serviceType));
    } catch (err) {
      setErrMsg(err instanceof ApiError ? err.message : "출석자 명단을 불러오지 못했습니다.");
      setOpened(null);
    }
  }

  const presentSet = new Set(attendees ?? []);
  const presentSaints = saints.filter((s) => presentSet.has(s.id));
  const absentSaints = saints.filter((s) => !presentSet.has(s.id));
  // 명부에서 지운 성도는 이름을 알 수 없어 수만 보여준다
  const unknownCount = (attendees ?? []).filter((id) => !saints.some((s) => s.id === id)).length;
  const listed = rosterTab === "present" ? presentSaints : absentSaints;

  useEffect(() => {
    (async () => {
      setLoading(true);
      setErrMsg("");
      try {
        setSessions(await onchurchAttendance.listSessions());
      } catch (err) {
        setErrMsg(err instanceof ApiError ? err.message : "출석 이력을 불러오지 못했습니다.");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  if (loading) return <p className="sm-loading">불러오는 중...</p>;
  if (errMsg && sessions.length === 0) return <div className="phone-msg phone-msg-error">{errMsg}</div>;
  if (sessions.length === 0) return <div className="sm-empty">아직 출석 기록이 없습니다.</div>;

  return (
    <>
      {errMsg && <div className="phone-msg phone-msg-error">{errMsg}</div>}
      <div className="sm-table-wrap">
        <table className="sm-table">
          <thead>
            <tr>
              <th>날짜</th>
              <th>예배</th>
              <th className="end">출석</th>
            </tr>
          </thead>
          <tbody>
            {sessions.map((s, i) => (
              <tr key={`${s.date}-${s.serviceType}-${i}`} className="click" onClick={() => void open(s)}>
                <td className="num">
                  <button type="button" className="sm-name" style={{ fontSize: 15 }} onClick={(e) => { e.stopPropagation(); void open(s); }}>
                    {s.date}
                  </button>
                </td>
                <td>{s.serviceType}</td>
                <td className="end num"><b style={{ color: "var(--ink)", fontSize: 16 }}>{s.count}</b>명 ›</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <SmDrawer
        open={opened !== null}
        title={opened ? `${opened.date} ${opened.serviceType}` : ""}
        onClose={() => setOpened(null)}
        footer={
          opened && canEdit(opened) ? (
            <button type="button" className="btn btn-primary" onClick={() => { onEdit(opened); setOpened(null); }}>
              이 날 출석 고치기
            </button>
          ) : null
        }
      >
        {attendees === null ? (
          <p className="sm-loading">불러오는 중...</p>
        ) : (
          <div>
            <div className="sm-tabs" role="tablist">
              <button type="button" role="tab" aria-selected={rosterTab === "present"} className={`sm-tab ${rosterTab === "present" ? "active" : ""}`} onClick={() => setRosterTab("present")}>
                출석 {attendees.length}
              </button>
              <button type="button" role="tab" aria-selected={rosterTab === "absent"} className={`sm-tab ${rosterTab === "absent" ? "active" : ""}`} onClick={() => setRosterTab("absent")}>
                결석 {absentSaints.length}
              </button>
            </div>
            {listed.length === 0 ? (
              <p className="sm-hint">{rosterTab === "present" ? "출석한 성도가 없습니다." : "모두 출석했습니다."}</p>
            ) : (
              <div className="sm-items">
                {listed.map((s) => (
                  <div key={s.id} className="sm-item">
                    <Avatar url={s.photoUrl} name={s.name} size={34} />
                    <span className="sm-item-main">
                      <b>{s.name}</b> {s.position && <span className="sm-hint">{s.position}</span>}
                    </span>
                    {s.phone && <span className="sm-item-meta">{s.phone}</span>}
                  </div>
                ))}
              </div>
            )}
            {rosterTab === "present" && unknownCount > 0 && (
              <p className="sm-note">명부에서 지운 성도 {unknownCount}명은 이름 없이 출석 수에만 들어 있습니다.</p>
            )}
            {rosterTab === "absent" && <p className="sm-note">결석은 지금 성도 명부 기준입니다(그 뒤에 등록한 성도도 포함).</p>}
          </div>
        )}
      </SmDrawer>
    </>
  );
}

function cutoffStr(weeks: number): string {
  const d = new Date();
  d.setDate(d.getDate() - weeks * 7);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function mmdd(date: string): string {
  const [, m, d] = date.split("-");
  return m && d ? `${m}/${d}` : date;
}

function SummaryCard({ label, value, sub }: { label: string; value: string; sub?: React.ReactNode }) {
  return (
    <div style={{ flex: "1 1 130px", padding: "14px 16px", border: "1px solid var(--line)", borderRadius: "var(--r-md)", background: "var(--surface)" }}>
      <div style={{ color: "var(--muted)", fontSize: 12.5, marginBottom: 6 }}>{label}</div>
      <div style={{ fontSize: 24, fontWeight: 800, lineHeight: 1.1 }}>{value}</div>
      {sub && <div style={{ fontSize: 12, marginTop: 4 }}>{sub}</div>}
    </div>
  );
}

export function AttendanceEditor() {
  const [view, setView] = useState<"check" | "history">("check");
  const [date, setDate] = useState(todayStr());
  const [serviceType, setServiceType] = useState("");

  const [saints, setSaints] = useState<ChurchSaint[]>([]);
  const [services, setServices] = useState<WorshipServiceItem[]>([]);
  const [present, setPresent] = useState<Set<number>>(new Set());
  const [loadingRoster, setLoadingRoster] = useState(true);
  const [loadingSession, setLoadingSession] = useState(false);
  const [errMsg, setErrMsg] = useState("");

  const [query, setQuery] = useState("");
  const [posFilter, setPosFilter] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(60);

  // 명단 + 예배안내(예배 종류) 로드 — 예배 종류는 홈페이지 예배안내에서 가져온다
  useEffect(() => {
    (async () => {
      setLoadingRoster(true);
      setErrMsg("");
      try {
        const [roster, svcs] = await Promise.all([
          onchurchChurchSaint.listMine(),
          onchurchWorshipService.listMine(),
        ]);
        setSaints(roster);
        const active = svcs.filter((s) => s.isActive);
        setServices(active);
        setServiceType((prev) => prev || active[0]?.name || "");
      } catch (err) {
        setErrMsg(err instanceof ApiError ? err.message : "성도 명부를 불러오지 못했습니다.");
      } finally {
        setLoadingRoster(false);
      }
    })();
  }, []);

  // 날짜/예배가 바뀌면 해당 세션 출석 현황 로드
  useEffect(() => {
    if (view !== "check" || !serviceType) return;
    let cancelled = false;
    (async () => {
      setLoadingSession(true);
      setErrMsg("");
      try {
        const ids = await onchurchAttendance.getSession(date, serviceType);
        if (!cancelled) setPresent(new Set(ids));
      } catch (err) {
        if (!cancelled) setErrMsg(err instanceof ApiError ? err.message : "출석 현황을 불러오지 못했습니다.");
      } finally {
        if (!cancelled) setLoadingSession(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [date, serviceType, view]);

  async function toggle(saint: ChurchSaint) {
    const next = !present.has(saint.id);
    // 낙관적 업데이트
    setPresent((prev) => {
      const s = new Set(prev);
      if (next) s.add(saint.id);
      else s.delete(saint.id);
      return s;
    });
    try {
      await onchurchAttendance.mark(date, serviceType, saint.id, next);
    } catch (err) {
      // 롤백
      setPresent((prev) => {
        const s = new Set(prev);
        if (next) s.delete(saint.id);
        else s.add(saint.id);
        return s;
      });
      setErrMsg(err instanceof ApiError ? err.message : "출석 저장에 실패했습니다.");
    }
  }

  const positions = useMemo(() => {
    const set = new Set<string>();
    saints.forEach((s) => s.position && set.add(s.position));
    return Array.from(set);
  }, [saints]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return saints
      .filter((s) => {
        if (posFilter && s.position !== posFilter) return false;
        if (!q) return true;
        return s.name.toLowerCase().includes(q) || (s.phone ?? "").includes(q);
      })
      // 즐겨찾기 먼저, 각 그룹 안에서는 이름 가나다순.
      .sort((a, b) => {
        if (!!a.isFavorite !== !!b.isFavorite) return a.isFavorite ? -1 : 1;
        return a.name.localeCompare(b.name, "ko");
      });
  }, [saints, query, posFilter]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const pageItems = filtered.slice((page - 1) * pageSize, page * pageSize);

  // 검색·필터·페이지크기가 바뀌면 1페이지로. 페이지 수가 줄면 범위 보정.
  useEffect(() => { setPage(1); }, [query, posFilter, pageSize]);
  useEffect(() => { if (page > pageCount) setPage(pageCount); }, [page, pageCount]);

  async function toggleFavorite(saint: ChurchSaint) {
    const next = !saint.isFavorite;
    // 낙관적 업데이트
    setSaints((prev) => prev.map((s) => (s.id === saint.id ? { ...s, isFavorite: next } : s)));
    try {
      await onchurchChurchSaint.updateFavorite(saint.id, next);
    } catch (err) {
      setSaints((prev) => prev.map((s) => (s.id === saint.id ? { ...s, isFavorite: !next } : s)));
      setErrMsg(err instanceof ApiError ? err.message : "즐겨찾기 저장에 실패했습니다.");
    }
  }

  async function markMany(targets: ChurchSaint[], targetPresent: boolean, confirmMsg?: string) {
    const changed = targets.filter((s) => present.has(s.id) !== targetPresent);
    if (changed.length === 0) return;
    if (confirmMsg && !confirm(confirmMsg.replace("{n}", String(changed.length)))) return;
    // 낙관적 업데이트
    setPresent((prev) => {
      const s = new Set(prev);
      changed.forEach((c) => (targetPresent ? s.add(c.id) : s.delete(c.id)));
      return s;
    });
    setErrMsg("");
    try {
      await Promise.all(changed.map((c) => onchurchAttendance.mark(date, serviceType, c.id, targetPresent)));
    } catch (err) {
      setErrMsg(err instanceof ApiError ? err.message : "일괄 처리 중 일부가 실패했습니다. 새로고침 해주세요.");
      // 안전하게 서버 상태 재로딩
      try {
        setPresent(new Set(await onchurchAttendance.getSession(date, serviceType)));
      } catch {
        /* ignore */
      }
    }
  }

  function setAll(targetPresent: boolean) {
    return markMany(filtered, targetPresent, targetPresent ? "{n}명을 모두 출석 처리할까요?" : undefined);
  }

  // 즐겨찾기한 성도만 일괄 출석.
  function markFavorites() {
    const favorites = filtered.filter((s) => s.isFavorite);
    if (favorites.length === 0) {
      setErrMsg("즐겨찾기한 성도가 없습니다.");
      return;
    }
    return markMany(favorites, true, "즐겨찾기 {n}명을 모두 출석 처리할까요?");
  }

  const disabled = loadingSession || !serviceType;

  return (
    <section className="admin-section sm">
      <div className="admin-section-head">
        <div className="admin-section-eyebrow">ATTENDANCE</div>
        <h2>출석체크</h2>
        <p>이름을 누르면 출석, 한 번 더 누르면 취소됩니다. 누르는 즉시 저장돼요.</p>
      </div>

      <div className="admin-section-body">
        <div className="sm-seg" role="tablist">
          <button type="button" role="tab" aria-selected={view === "check"} className={view === "check" ? "active" : ""} onClick={() => setView("check")}>출석체크</button>
          <button type="button" role="tab" aria-selected={view === "history"} className={view === "history" ? "active" : ""} onClick={() => setView("history")}>지난 출석</button>
        </div>

        {errMsg && <div className="phone-msg phone-msg-error">{errMsg}</div>}

        {view === "history" ? (
          <HistoryView
            saints={saints}
            // 지금 예배안내에 없는 예배(이름을 바꿨거나 지움)는 출석체크 화면에서 고를 수 없어 고치기를 막는다
            canEdit={(s) => services.some((svc) => svc.name === s.serviceType)}
            onEdit={(s) => {
              setDate(s.date);
              setServiceType(s.serviceType);
              setView("check");
            }}
          />
        ) : (
          <>
            <div className="sm-att-controls">
              <label>
                날짜
                <input className="sm-input" type="date" value={date} onChange={(e) => setDate(e.target.value || todayStr())} />
              </label>
              <label>
                예배
                <select className="sm-input" value={serviceType} onChange={(e) => setServiceType(e.target.value)} disabled={services.length === 0}>
                  {services.length === 0 ? (
                    <option value="">예배안내에 예배가 없습니다</option>
                  ) : (
                    services.map((s) => (
                      <option key={s.id} value={s.name}>
                        {s.name}{s.time ? ` (${s.time})` : ""}
                      </option>
                    ))
                  )}
                </select>
              </label>
            </div>

            <div className="sm-att-bar">
              <div className="sm-att-count" aria-live="polite">
                <strong>{present.size}</strong>
                <span>/ {saints.length}명 출석</span>
              </div>
              <div className="sm-att-actions">
                <button type="button" onClick={markFavorites} disabled={disabled}>★ 즐겨찾기 모두 출석</button>
                <button type="button" onClick={() => setAll(true)} disabled={disabled}>보이는 성도 모두 출석</button>
                <button type="button" onClick={() => setAll(false)} disabled={disabled}>모두 취소</button>
              </div>
            </div>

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
            </div>

            {loadingRoster ? (
              <p className="sm-loading">불러오는 중...</p>
            ) : services.length === 0 ? (
              <div className="sm-empty">홈페이지 <b>예배안내</b>에 예배를 먼저 등록해 주세요.<br />등록한 예배를 골라 출석을 체크합니다.</div>
            ) : saints.length === 0 ? (
              <div className="sm-empty">먼저 성도 명부에 성도를 등록해 주세요.</div>
            ) : filtered.length === 0 ? (
              <div className="sm-empty">찾는 성도가 없습니다.</div>
            ) : (
              <>
                <div className="sm-tiles">
                  {pageItems.map((s) => {
                    const on = present.has(s.id);
                    return (
                      <button
                        key={s.id}
                        type="button"
                        className={`sm-tile ${on ? "on" : ""}`}
                        onClick={() => toggle(s)}
                        aria-pressed={on}
                        aria-label={`${s.name} ${on ? "출석함" : "출석 안 함"}`}
                        disabled={disabled}
                      >
                        <Avatar url={on ? null : s.photoUrl} name={on ? "✓" : s.name} />
                        <span style={{ minWidth: 0 }}>
                          <span className="sm-tile-name">{s.name}</span>
                          {s.position && <span className="sm-tile-pos">{s.position}</span>}
                        </span>
                        <span
                          role="button"
                          tabIndex={0}
                          className={`sm-tile-star ${s.isFavorite ? "on" : ""}`}
                          aria-label={s.isFavorite ? "즐겨찾기 해제" : "즐겨찾기"}
                          aria-pressed={s.isFavorite}
                          onClick={(e) => { e.stopPropagation(); void toggleFavorite(s); }}
                          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); void toggleFavorite(s); } }}
                        >
                          {s.isFavorite ? "★" : "☆"}
                        </span>
                      </button>
                    );
                  })}
                </div>
                {pageCount > 1 && (
                  <div className="sm-foot">
                    <PageSizeSelect pageSize={pageSize} onChange={setPageSize} options={[30, 60, 120]} />
                    <Pager page={page} pageCount={pageCount} onChange={setPage} />
                  </div>
                )}
              </>
            )}
          </>
        )}
      </div>
    </section>
  );
}
