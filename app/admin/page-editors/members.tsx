"use client";

import { useEffect, useMemo, useState } from "react";
import { ApiError, onchurchChurchMember, onchurchChurchSaint, onchurchFinance, type ChurchMember, type ChurchSaint } from "@/lib/api-client";
import { SmAvatar, SmMenu, SmSearch } from "./sm-ui";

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

const sameName = (a: string, b: string) => a.replace(/\s/g, "") === b.replace(/\s/g, "");

/** 회원이 이미 성도 명부에 있는지 — 이름과 연락처가 모두 같아야 같은 사람으로 본다.
 *  (가족이 한 번호를 같이 쓰는 경우가 많아 연락처만으로는 가르지 않는다. 연락처가 없으면 둘 다 없을 때만.) */
function findSaint(member: ChurchMember, saints: ChurchSaint[]): ChurchSaint | undefined {
  const phone = digits(member.phone);
  return saints.find((s) => sameName(s.name, member.name) && digits(s.phone) === phone);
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
  // 재정 관리를 볼 수 있는 관리자 — 교회 대표만 정한다(대표가 아니면 null 이라 칸이 안 보인다).
  const [financeViewers, setFinanceViewers] = useState<number[] | null>(null);

  useEffect(() => { void load(); }, []);

  async function load() {
    setStatus("loading"); setErrMsg("");
    try {
      const [m, s, fa] = await Promise.all([
        onchurchChurchMember.listMine(),
        onchurchChurchSaint.listMine().catch(() => [] as ChurchSaint[]),
        onchurchFinance.access().catch(() => null),
      ]);
      setMembers(m);
      setSaints(s);
      setFinanceViewers(fa?.isOwner ? fa.viewerIds : null);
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
    try {
      await onchurchChurchMember.changeRole(m.id, role);
      // 멤버로 내리면 재정 관리 권한도 함께 뺀다(남겨 둬도 관리자가 아니면 볼 수 없지만, 다시 올릴 때 저절로 생기지 않게).
      if (role === "member" && financeViewers?.includes(m.id)) await onchurchFinance.setViewers(financeViewers.filter((id) => id !== m.id));
      await load();
    }
    catch (err) { setErrMsg(err instanceof ApiError ? err.message : "등급 변경에 실패했습니다."); setStatus("idle"); }
  }

  async function setFinance(m: ChurchMember, on: boolean) {
    if (!financeViewers) return;
    setStatus("updating"); setErrMsg(""); setNotice("");
    try {
      const r = await onchurchFinance.setViewers(on ? [...financeViewers, m.id] : financeViewers.filter((id) => id !== m.id));
      setFinanceViewers(r.viewerIds);
      setNotice(on ? `${m.name} 님이 재정 관리를 볼 수 있어요.` : `${m.name} 님은 이제 재정 관리를 볼 수 없어요.`);
    } catch (err) {
      setErrMsg(err instanceof ApiError ? err.message : "재정 관리 권한을 바꾸지 못했습니다.");
    } finally {
      setStatus("idle");
    }
  }

  /** 회원의 이름·연락처로 성도 명부에 새 성도를 만든다. 나머지 정보는 성도 명부에서 채운다. */
  async function register(targets: ChurchMember[]) {
    if (targets.length === 0) return;
    if (targets.length > 1 && !confirm(`성도 명부에 없는 회원 ${targets.length}명을 명부로 옮길까요?`)) return;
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
      setNotice(targets.length === 1 ? `${targets[0].name} 님을 성도 명부로 옮겼습니다. 직분·생년월일은 성도 명부에서 채워 주세요.` : `${done}명을 성도 명부로 옮겼습니다.`);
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
        <p>홈페이지에 가입한 회원입니다. 성도 명부에 옮기면 출석·심방을 함께 관리할 수 있어요.</p>
      </div>

      <div className="admin-section-body">
        {errMsg && <div className="phone-msg phone-msg-error">{errMsg}</div>}
        {notice && <div className="phone-msg phone-msg-success" role="status">{notice}</div>}

        <div className="sm-toolbar">
          <SmSearch value={query} onChange={setQuery} placeholder="이름·아이디·연락처로 찾기" />
          <div className="sm-toolbar-end">
            <span className="sm-total">전체 <b>{members.length}</b>명</span>
            {unregistered.length > 0 && status !== "loading" && (
              <button type="button" className="btn btn-primary" onClick={() => register(unregistered)} disabled={busy}>
                {status === "registering" ? "옮기는 중..." : `명부에 없는 ${unregistered.length}명 옮기기`}
              </button>
            )}
          </div>
        </div>

        {status === "loading" ? (
          <p className="sm-loading">불러오는 중...</p>
        ) : members.length === 0 ? (
          <div className="sm-empty">아직 가입한 회원이 없습니다.<br />교회 홈페이지 오른쪽 위 ‘로그인’에서 성도님들이 가입할 수 있어요.</div>
        ) : filtered.length === 0 ? (
          <div className="sm-empty">찾는 회원이 없습니다.</div>
        ) : (
          <div className="sm-table-wrap">
            <table className="sm-table">
              <thead>
                <tr>
                  <th>이름</th>
                  <th>연락처</th>
                  <th className="opt">가입일</th>
                  <th className="opt">권한</th>
                  <th>성도 명부</th>
                  <th aria-label="더 보기" />
                </tr>
              </thead>
              <tbody>
                {filtered.map((m) => {
                  const role = ROLE_BADGE[m.churchRole] ?? ROLE_BADGE.member;
                  const inRoster = !!findSaint(m, saints);
                  const menu = m.churchRole === "owner" ? [] : [
                    m.churchRole === "admin"
                      ? { label: "멤버로 바꾸기", onClick: () => changeRole(m, "member"), disabled: busy }
                      : { label: "관리자로 올리기", onClick: () => changeRole(m, "admin"), disabled: busy },
                    ...(financeViewers && m.churchRole === "admin"
                      ? [financeViewers.includes(m.id)
                        ? { label: "재정 관리 권한 빼기", onClick: () => setFinance(m, false), disabled: busy }
                        : { label: "재정 관리 맡기기", onClick: () => setFinance(m, true), disabled: busy }]
                      : []),
                    { label: "회원 삭제", onClick: () => remove(m), danger: true, disabled: busy },
                  ];
                  return (
                    <tr key={m.id}>
                      <td>
                        <div className="sm-person">
                          <SmAvatar url={null} name={m.name} size={38} />
                          <div style={{ minWidth: 0 }}>
                            <span className="sm-name" style={{ cursor: "default" }}>{m.name}</span>
                            <span className="sm-sub">{m.loginId}</span>
                          </div>
                        </div>
                      </td>
                      <td className="num">{m.phone || <span className="dim">—</span>}</td>
                      <td className="num opt">{formatDate(m.createdAt)}</td>
                      <td className="opt">{m.churchRole === "member" ? <span className="dim">멤버</span> : <span className={`sm-pill ${role.tone === "gold" ? "gold" : "navy"}`}>{role.label}</span>}
                        {m.churchRole === "admin" && financeViewers?.includes(m.id) && <span className="sm-pill green" style={{ marginLeft: 4 }}>재정</span>}
                      </td>
                      <td>
                        {inRoster ? (
                          <span className="sm-pill green">등록됨</span>
                        ) : (
                          <button type="button" className="btn btn-secondary" onClick={() => register([m])} disabled={busy}>
                            옮기기
                          </button>
                        )}
                      </td>
                      <td className="end">{menu.length > 0 && <SmMenu label={`${m.name} 회원 관리`} items={menu} />}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
