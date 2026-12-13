"use client";

import { useEffect, useMemo, useState } from "react";
import { ApiError, onchurchChurch, onchurchChurchMember, onchurchChurchSaint, type ChurchMember, type ChurchPermission, type ChurchSaint } from "@/lib/api-client";
import { SmAvatar, SmDrawer, SmMenu, SmSearch } from "./sm-ui";

type Status = "idle" | "loading" | "deleting" | "updating" | "registering";

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;
}

// 마스터는 모든 영역 + 결제·자료 + 권한 정하기. 교회를 만든 사람(최고 마스터)은 늘 마스터이고 바꿀 수 없다.
const PERMISSION_OPTIONS: { key: ChurchPermission; label: string; desc: string }[] = [
  { key: "master", label: "마스터", desc: "모든 메뉴 · 결제와 자료 내려받기 · 다른 회원 권한 정하기" },
  { key: "site", label: "홈페이지", desc: "디자인, 설교·공지·앨범 등 홈페이지 내용" },
  { key: "saints", label: "성도관리", desc: "성도 명부, 심방, 출석, 홈페이지 회원" },
  { key: "finance", label: "재정 관리", desc: "수입·지출 장부와 보고" },
  { key: "ppt", label: "주보로 PPT 만들기", desc: "주보로 예배 PPT 만들기" },
];
const PERMISSION_LABEL = Object.fromEntries(PERMISSION_OPTIONS.map((o) => [o.key, o.label])) as Record<ChurchPermission, string>;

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
  // 내가 교회 마스터인지 — 마스터만 다른 회원의 권한을 정한다.
  const [isMaster, setIsMaster] = useState(false);
  // 권한 정하기 창: 대상 회원과 고르는 중인 권한
  const [permTarget, setPermTarget] = useState<ChurchMember | null>(null);
  const [permDraft, setPermDraft] = useState<ChurchPermission[]>([]);

  useEffect(() => { void load(); }, []);

  async function load() {
    setStatus("loading"); setErrMsg("");
    try {
      const [m, s, me] = await Promise.all([
        onchurchChurchMember.listMine(),
        onchurchChurchSaint.listMine().catch(() => [] as ChurchSaint[]),
        onchurchChurch.getMine().catch(() => null),
      ]);
      setMembers(m);
      setSaints(s);
      setIsMaster(!!me?.permissions?.includes("master"));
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

  function openPermissions(m: ChurchMember) {
    setPermTarget(m);
    setPermDraft(m.permissions ?? []);
  }

  function togglePermission(key: ChurchPermission, on: boolean) {
    setPermDraft((d) => (on ? [...d, key] : d.filter((k) => k !== key)));
  }

  async function savePermissions() {
    if (!permTarget) return;
    const m = permTarget;
    setStatus("updating"); setErrMsg(""); setNotice("");
    try {
      const saved = await onchurchChurchMember.setPermissions(m.id, permDraft);
      setPermTarget(null);
      setNotice(saved.length === 0
        ? `${m.name} 님은 이제 관리자 페이지에 들어올 수 없어요.`
        : `${m.name} 님 권한: ${saved.map((k) => PERMISSION_LABEL[k]).join(", ")}`);
      await load();
    } catch (err) {
      setErrMsg(err instanceof ApiError ? err.message : "권한을 바꾸지 못했습니다.");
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
                  const inRoster = !!findSaint(m, saints);
                  const perms = m.permissions ?? [];
                  const menu = m.churchRole === "owner" ? [] : [
                    ...(isMaster ? [{ label: "권한 정하기", onClick: () => openPermissions(m), disabled: busy }] : []),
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
                      <td className="opt">
                        {m.churchRole === "owner" ? (
                          <span className="sm-pill gold">최고 마스터</span>
                        ) : perms.includes("master") ? (
                          <span className="sm-pill navy">마스터</span>
                        ) : perms.length === 0 ? (
                          <span className="dim">회원</span>
                        ) : (
                          <span className="sm-perm-pills">{perms.map((k) => <span key={k} className="sm-pill">{PERMISSION_LABEL[k]}</span>)}</span>
                        )}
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
      <SmDrawer
        open={!!permTarget}
        title={permTarget ? `${permTarget.name} 님 권한` : "권한"}
        onClose={() => setPermTarget(null)}
        footer={
          <>
            <button type="button" className="btn btn-secondary" onClick={() => setPermTarget(null)}>취소</button>
            <button type="button" className="btn btn-primary" onClick={() => void savePermissions()} disabled={busy}>
              {status === "updating" ? "저장 중..." : "저장"}
            </button>
          </>
        }
      >
        <p className="sm-hint">하나라도 주면 관리자 페이지에 들어와 받은 메뉴만 볼 수 있어요. 모두 끄면 일반 회원이 돼요.</p>
        <div className="sm-perm-list">
          {PERMISSION_OPTIONS.map((o) => {
            const viaMaster = o.key !== "master" && permDraft.includes("master");
            return (
              <label key={o.key} className={`sm-perm-option ${viaMaster ? "is-implied" : ""}`}>
                <input
                  type="checkbox"
                  checked={viaMaster || permDraft.includes(o.key)}
                  disabled={viaMaster}
                  onChange={(e) => togglePermission(o.key, e.target.checked)}
                />
                <span>
                  <b>{o.label}</b>
                  <small>{viaMaster ? "마스터는 모든 메뉴를 볼 수 있어요" : o.desc}</small>
                </span>
              </label>
            );
          })}
        </div>
      </SmDrawer>
    </section>
  );
}
