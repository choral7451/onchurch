"use client";

import { useEffect, useMemo, useState } from "react";
import { ApiError, onchurchChurchMember, onchurchChurchSaint, type ChurchMember, type ChurchSaint } from "@/lib/api-client";
import { SmAvatar, SmSearch } from "./sm-ui";

type Status = "idle" | "loading" | "deleting" | "updating" | "registering";

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;
}

const ROLE_BADGE: Record<string, { label: string; tone: string }> = {
  owner: { label: "오너", tone: "gold" },
  admin: { label: "관리자", tone: "accent" },
  member: { label: "멤버", tone: "" },
};

const digits = (v: string | null | undefined) => (v ?? "").replace(/\D/g, "");

/** 회원이 이미 성도 명부에 있는지 — 연락처가 같으면 같은 사람, 연락처가 없으면 이름으로 본다. */
function findSaint(member: ChurchMember, saints: ChurchSaint[]): ChurchSaint | undefined {
  const phone = digits(member.phone);
  if (phone) return saints.find((s) => digits(s.phone) === phone);
  return saints.find((s) => !digits(s.phone) && s.name.trim() === member.name.trim());
}

/** 010-1234-5678 형태로 맞춘다(성도 명부와 같은 형식). */
function formatPhone(v: string): string | null {
  const d = digits(v).slice(0, 11);
  if (!d) return null;
  if (d.startsWith("02")) return d.length <= 9 ? `${d.slice(0, 2)}-${d.slice(2, 5)}-${d.slice(5)}` : `${d.slice(0, 2)}-${d.slice(2, 6)}-${d.slice(6)}`;
  return d.length <= 10 ? `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}` : `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}`;
}

export function MembersEditor() {
  const [members, setMembers] = useState<ChurchMember[]>([]);
  const [saints, setSaints] = useState<ChurchSaint[]>([]);
  const [status, setStatus] = useState<Status>("loading");
  const [errMsg, setErrMsg] = useState("");
  const [notice, setNotice] = useState("");
  const [query, setQuery] = useState("");

  useEffect(() => { void load(); }, []);

  async function load() {
    setStatus("loading"); setErrMsg("");
    try {
      const [m, s] = await Promise.all([onchurchChurchMember.listMine(), onchurchChurchSaint.listMine().catch(() => [] as ChurchSaint[])]);
      setMembers(m);
      setSaints(s);
    } catch (err) {
      setErrMsg(err instanceof ApiError ? err.message : "회원 목록을 불러오지 못했습니다.");
    } finally {
      setStatus("idle");
    }
  }

  async function remove(m: ChurchMember) {
    if (!confirm(`'${m.name}'(${m.loginId}) 회원을 삭제할까요? 되돌릴 수 없습니다.`)) return;
    setStatus("deleting"); setErrMsg(""); setNotice("");
    try { await onchurchChurchMember.remove(m.id); await load(); }
    catch (err) { setErrMsg(err instanceof ApiError ? err.message : "삭제에 실패했습니다."); setStatus("idle"); }
  }

  async function changeRole(m: ChurchMember, role: "admin" | "member") {
    const label = role === "admin" ? "관리자로 승급" : "멤버로 변경";
    if (!confirm(`'${m.name}'(${m.loginId}) 회원을 ${label}할까요?${role === "admin" ? " 관리자는 관리자페이지에서 교회를 관리할 수 있습니다." : ""}`)) return;
    setStatus("updating"); setErrMsg(""); setNotice("");
    try { await onchurchChurchMember.changeRole(m.id, role); await load(); }
    catch (err) { setErrMsg(err instanceof ApiError ? err.message : "등급 변경에 실패했습니다."); setStatus("idle"); }
  }

  /** 회원의 이름·연락처로 성도 명부에 새 성도를 만든다. 나머지 정보는 성도 명부에서 채운다. */
  async function register(targets: ChurchMember[]) {
    if (targets.length === 0) return;
    if (targets.length > 1 && !confirm(`명부에 없는 회원 ${targets.length}명을 성도 명부에 등록할까요?`)) return;
    setStatus("registering"); setErrMsg(""); setNotice("");
    let done = 0;
    try {
      for (const m of targets) {
        await onchurchChurchSaint.create({
          name: m.name.trim(),
          phone: formatPhone(m.phone ?? ""),
          photoUrl: null,
          birthDate: null,
          gender: null,
          email: null,
          address: null,
          position: null,
          ordinationDate: null,
          faithLevel: null,
          tagIds: [],
        });
        done++;
      }
      setNotice(targets.length === 1 ? `${targets[0].name} 님을 성도 명부에 등록했습니다. 직분·생년월일은 성도 명부에서 채워 주세요.` : `${done}명을 성도 명부에 등록했습니다.`);
    } catch (err) {
      setErrMsg(`${done > 0 ? `${done}명 등록 후 ` : ""}${err instanceof ApiError ? err.message : "성도 명부 등록에 실패했습니다."}`);
    } finally {
      try { setSaints(await onchurchChurchSaint.listMine()); } catch { /* 목록은 다음에 다시 불러온다 */ }
      setStatus("idle");
    }
  }

  const busy = status !== "idle";

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return members;
    return members.filter((m) => m.name.toLowerCase().includes(q) || m.loginId.toLowerCase().includes(q) || (m.phone ?? "").includes(q));
  }, [members, query]);

  const unregistered = useMemo(() => members.filter((m) => !findSaint(m, saints)), [members, saints]);

  return (
    <section className="admin-section sm">
      <div className="admin-section-head">
        <div className="admin-section-eyebrow">MEMBERS</div>
        <h2>홈페이지 회원</h2>
        <p>우리 교회 홈페이지에 가입한 회원입니다. <b>성도 명부에 등록</b>하면 출석·심방을 관리할 수 있고, <b>관리자</b>로 올리면 함께 교회를 관리할 수 있습니다.</p>
      </div>

      <div className="admin-section-body sm-stack">
        {errMsg && <div className="phone-msg phone-msg-error">{errMsg}</div>}
        {notice && <div className="phone-msg phone-msg-success" role="status">{notice}</div>}

        <div className="sm-toolbar">
          <div className="sm-toolbar-left">
            <span>전체 <b>{members.length}</b>명</span>
            {status !== "loading" && members.length > 0 && <span>· 명부 미등록 <b>{unregistered.length}</b>명</span>}
          </div>
          <div className="sm-toolbar-right">
            <SmSearch value={query} onChange={setQuery} placeholder="이름·아이디·연락처 검색" />
            {unregistered.length > 1 && (
              <button type="button" className="btn btn-secondary" onClick={() => register(unregistered)} disabled={busy}>
                {status === "registering" ? "등록 중..." : `미등록 ${unregistered.length}명 모두 등록`}
              </button>
            )}
          </div>
        </div>

        {status === "loading" ? (
          <p className="sm-hint">불러오는 중...</p>
        ) : filtered.length === 0 ? (
          <div className="sm-empty">{members.length === 0 ? "아직 가입한 회원이 없습니다." : "검색 결과가 없습니다."}</div>
        ) : (
          <div className="sm-list">
            {filtered.map((m) => {
              const role = ROLE_BADGE[m.churchRole] ?? ROLE_BADGE.member;
              const inRoster = !!findSaint(m, saints);
              return (
                <div key={m.id} className="sm-row">
                  <SmAvatar url={null} name={m.name} />
                  <div className="sm-row-main">
                    <div className="sm-row-title">
                      {m.name}
                      <span className="sm-muted">@{m.loginId}</span>
                      <span className={`sm-badge ${role.tone}`}>{role.label}</span>
                      {inRoster && <span className="sm-badge ok">명부 등록됨</span>}
                    </div>
                    <div className="sm-row-sub">{m.phone || "연락처 없음"} · 가입 {formatDate(m.createdAt)}</div>
                  </div>
                  <div className="sm-row-end">
                    {!inRoster && (
                      <button type="button" className="btn btn-secondary" onClick={() => register([m])} disabled={busy}>
                        명부에 등록
                      </button>
                    )}
                    {m.churchRole !== "owner" && (
                      <>
                        {m.churchRole === "admin" ? (
                          <button type="button" className="btn btn-ghost" onClick={() => changeRole(m, "member")} disabled={busy}>멤버로 변경</button>
                        ) : (
                          <button type="button" className="btn btn-ghost" onClick={() => changeRole(m, "admin")} disabled={busy}>관리자로 승급</button>
                        )}
                        <button type="button" className="btn btn-ghost" onClick={() => remove(m)} disabled={busy}>삭제</button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
