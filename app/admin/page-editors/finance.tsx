"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ApiError,
  FINANCE_METHODS,
  onchurchChurchMember,
  onchurchChurchSaint,
  type ChurchMember,
  onchurchFinance,
  type ChurchSaint,
  type FinanceCategories,
  type FinanceEntry,
  type FinanceEntryInput,
  type FinanceGiver,
  type FinanceKind,
  type FinanceLedger,
  type FinanceMethod,
  type FinanceReport,
} from "@/lib/api-client";
import { SmSearch } from "./sm-ui";

/** 재정 관리 — 수입·지출 장부, 한 해 보고, 헌금자별 합계. 스타일은 globals.css 의 .fin-* */

type Tab = "ledger" | "report" | "givers";
type KindFilter = "all" | FinanceKind;

const KIND_LABEL: Record<FinanceKind, string> = { income: "수입", expense: "지출" };
const WEEK = ["일", "월", "화", "수", "목", "금", "토"];

function won(n: number): string {
  return n.toLocaleString("ko-KR");
}

function signedWon(n: number): string {
  return `${n < 0 ? "−" : ""}${won(Math.abs(n))}`;
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function todayYmd(): string {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function shiftMonth(month: string, delta: number): string {
  const y = Number(month.slice(0, 4));
  const m = Number(month.slice(5, 7)) - 1 + delta;
  const d = new Date(y, m, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

function monthLabel(month: string): string {
  return `${month.slice(0, 4)}년 ${Number(month.slice(5, 7))}월`;
}

function dayLabel(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const w = new Date(y, m - 1, d).getDay();
  return `${m}월 ${d}일 (${WEEK[w]})`;
}

/** 이 달을 보고 있으면 오늘, 아니면 그 달 1일 */
function defaultDate(month: string): string {
  const t = todayYmd();
  return t.startsWith(month) ? t : `${month}-01`;
}

function digitsOnly(v: string): string {
  return v.replace(/[^0-9]/g, "").replace(/^0+(?=\d)/, "").slice(0, 12);
}

function errText(err: unknown, fallback: string): string {
  return err instanceof ApiError ? err.message : fallback;
}

/** 엑셀에서 한글이 깨지지 않게 BOM 을 붙인 CSV 로 내려받기 */
function downloadCsv(name: string, rows: (string | number)[][]) {
  const esc = (v: string | number) => {
    const s = String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const blob = new Blob(["﻿" + rows.map((r) => r.map(esc).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

type Draft = {
  kind: FinanceKind;
  date: string;
  category: string;
  amount: string; // 숫자만
  person: string;
  method: FinanceMethod | "";
  memo: string;
};

export function FinanceEditor() {
  const [tab, setTab] = useState<Tab>("ledger");
  const [month, setMonth] = useState(() => todayYmd().slice(0, 7));

  return (
    <section className="admin-section fin">
      <div className="fin-head">
        <h2>재정 관리</h2>
        <div className="fin-tabs" role="tablist" aria-label="재정 관리 보기">
          {(
            [
              ["ledger", "장부"],
              ["report", "연간 보고"],
              ["givers", "헌금자별"],
            ] as const
          ).map(([k, label]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>
              {label}
            </button>
          ))}
        </div>
      </div>

      {tab === "ledger" && <Ledger month={month} setMonth={setMonth} />}
      {tab === "report" && <Report year={Number(month.slice(0, 4))} setYear={(y) => setMonth(`${y}${month.slice(4)}`)} />}
      {tab === "givers" && <Givers year={Number(month.slice(0, 4))} setYear={(y) => setMonth(`${y}${month.slice(4)}`)} />}
    </section>
  );
}

function Stepper({ label, onPrev, onNext, onToday, todayLabel }: { label: string; onPrev: () => void; onNext: () => void; onToday?: () => void; todayLabel?: string }) {
  return (
    <div className="fin-stepper">
      <button type="button" onClick={onPrev} aria-label="이전">
        ‹
      </button>
      <strong>{label}</strong>
      <button type="button" onClick={onNext} aria-label="다음">
        ›
      </button>
      {onToday && (
        <button type="button" className="fin-today" onClick={onToday}>
          {todayLabel}
        </button>
      )}
    </div>
  );
}

// ───────────────────────── 장부 ─────────────────────────

function Ledger({ month, setMonth }: { month: string; setMonth: (m: string) => void }) {
  const [data, setData] = useState<FinanceLedger | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState("");
  const [saints, setSaints] = useState<ChurchSaint[]>([]);
  const [filter, setFilter] = useState<KindFilter>("all");
  const [query, setQuery] = useState("");
  const [showSettings, setShowSettings] = useState(false);
  const [toast, setToast] = useState<{ text: string; undo?: () => void } | null>(null);

  const load = useCallback(
    (m: string) =>
      onchurchFinance.ledger(m).then(
        (r) => {
          setData(r);
          setLoadErr("");
          setLoading(false);
        },
        (err) => {
          setLoadErr(errText(err, "장부를 불러오지 못했어요."));
          setLoading(false);
        },
      ),
    [],
  );

  useEffect(() => {
    void load(month);
  }, [month, load]);

  useEffect(() => {
    onchurchChurchSaint.listMine().then(setSaints).catch(() => {});
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(t);
  }, [toast]);

  // 다른 달로 넘어가는 동안에는 지난 달 내용을 보여 주지 않는다.
  const current = data && data.month === month ? data : null;
  const entries = useMemo(() => current?.entries ?? [], [current]);
  const income = entries.filter((e) => e.kind === "income").reduce((s, e) => s + e.amount, 0);
  const expense = entries.filter((e) => e.kind === "expense").reduce((s, e) => s + e.amount, 0);
  const carry = current?.carryOver ?? 0;

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return entries.filter(
      (e) =>
        (filter === "all" || e.kind === filter) &&
        (!q || [e.category, e.person ?? "", e.memo ?? "", e.method ?? "", String(e.amount)].some((v) => v.toLowerCase().includes(q))),
    );
  }, [entries, filter, query]);

  const byDay = useMemo(() => {
    const groups: { date: string; items: FinanceEntry[]; income: number; expense: number }[] = [];
    for (const e of shown) {
      let g = groups[groups.length - 1];
      if (!g || g.date !== e.date) {
        g = { date: e.date, items: [], income: 0, expense: 0 };
        groups.push(g);
      }
      g.items.push(e);
      g[e.kind] += e.amount;
    }
    return groups;
  }, [shown]);

  const [editing, setEditing] = useState<FinanceEntry | null>(null);

  async function removeEntry(e: FinanceEntry) {
    try {
      await onchurchFinance.remove(e.id);
      setEditing(null);
      await load(month);
      const { id: _id, ...input } = e;
      void _id;
      setToast({
        text: `${e.category} ${won(e.amount)}원을 지웠어요.`,
        undo: async () => {
          setToast(null);
          await onchurchFinance.create(input);
          await load(month);
        },
      });
    } catch (err) {
      setToast({ text: errText(err, "지우지 못했어요.") });
    }
  }

  function exportMonth() {
    const rows: (string | number)[][] = [["날짜", "구분", "항목", "이름", "방법", "금액", "메모"]];
    for (const e of [...entries].reverse()) {
      rows.push([e.date, KIND_LABEL[e.kind], e.category, e.person ?? "", e.method ?? "", e.kind === "income" ? e.amount : -e.amount, e.memo ?? ""]);
    }
    rows.push([], ["이월", "", "", "", "", carry, ""], ["수입 합계", "", "", "", "", income, ""], ["지출 합계", "", "", "", "", -expense, ""], ["잔액", "", "", "", "", carry + income - expense, ""]);
    downloadCsv(`재정장부_${month}.csv`, rows);
  }

  const monthTotals = useMemo(() => {
    const out: Record<FinanceKind, { category: string; total: number }[]> = { income: [], expense: [] };
    const map = new Map<string, { kind: FinanceKind; category: string; total: number }>();
    for (const e of entries) {
      const k = `${e.kind}\u0000${e.category}`;
      const cur = map.get(k) ?? { kind: e.kind, category: e.category, total: 0 };
      cur.total += e.amount;
      map.set(k, cur);
    }
    for (const v of map.values()) out[v.kind].push(v);
    out.income.sort((a, b) => b.total - a.total);
    out.expense.sort((a, b) => b.total - a.total);
    return out;
  }, [entries]);

  return (
    <div className="fin-body">
      <div className="fin-bar">
        <Stepper
          label={monthLabel(month)}
          onPrev={() => setMonth(shiftMonth(month, -1))}
          onNext={() => setMonth(shiftMonth(month, 1))}
          onToday={month === todayYmd().slice(0, 7) ? undefined : () => setMonth(todayYmd().slice(0, 7))}
          todayLabel="이번 달"
        />
        <div className="fin-bar-end">
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setShowSettings((v) => !v)} aria-expanded={showSettings}>
            설정
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={exportMonth} disabled={!data}>
            엑셀로 받기
          </button>
        </div>
      </div>

      {loadErr && <div className="phone-msg phone-msg-error">{loadErr}</div>}

      <div className="fin-cards">
        <div className="fin-card">
          <span>지난달에서 넘어온 돈</span>
          <b className={carry < 0 ? "neg" : ""}>{signedWon(carry)}</b>
        </div>
        <div className="fin-card income">
          <span>이번 달 수입</span>
          <b>+{won(income)}</b>
        </div>
        <div className="fin-card expense">
          <span>이번 달 지출</span>
          <b>−{won(expense)}</b>
        </div>
        <div className="fin-card total">
          <span>{monthLabel(month)} 잔액</span>
          <b className={carry + income - expense < 0 ? "neg" : ""}>{signedWon(carry + income - expense)}</b>
        </div>
      </div>

      {showSettings && data && (
        <Settings
          categories={data.categories}
          openingBalance={data.openingBalance}
          onChanged={(c, ob) => setData((d) => (d ? { ...d, categories: c ?? d.categories, openingBalance: ob ?? d.openingBalance, carryOver: ob !== undefined ? d.carryOver - d.openingBalance + ob : d.carryOver } : d))}
        />
      )}

      {data && (
        <EntryForm
          key={editing ? `edit-${editing.id}` : `new-${month}`}
          month={month}
          categories={data.categories}
          saints={saints}
          editing={editing}
          onCancel={() => setEditing(null)}
          onDelete={editing ? () => void removeEntry(editing) : undefined}
          onSaved={async (msg) => {
            setEditing(null);
            await load(month);
            setToast({ text: msg });
          }}
        />
      )}

      <div className="fin-main">
        <div className="fin-list">
          <div className="fin-list-tools">
            <div className="fin-seg" role="group" aria-label="구분">
              {(["all", "income", "expense"] as const).map((k) => (
                <button key={k} type="button" className={filter === k ? "on" : ""} aria-pressed={filter === k} onClick={() => setFilter(k)}>
                  {k === "all" ? "전체" : KIND_LABEL[k]}
                </button>
              ))}
            </div>
            <SmSearch value={query} onChange={setQuery} placeholder="항목·이름·메모로 찾기" />
          </div>

          {loading || !current ? (
            <p className="sm-loading">불러오는 중...</p>
          ) : entries.length === 0 ? (
            <div className="fin-empty">
              <b>{monthLabel(month)}에 적은 내용이 없어요.</b>
              <span>위 입력 줄에 항목·금액을 적고 Enter 를 누르면 바로 장부에 들어가요.</span>
            </div>
          ) : shown.length === 0 ? (
            <div className="fin-empty">찾는 내용이 없어요.</div>
          ) : (
            <div className="fin-days">
              {byDay.map((g) => (
                <div key={g.date} className="fin-day">
                  <div className="fin-day-head">
                    <b>{dayLabel(g.date)}</b>
                    <span>
                      {g.income > 0 && <em className="in">+{won(g.income)}</em>}
                      {g.expense > 0 && <em className="out">−{won(g.expense)}</em>}
                    </span>
                  </div>
                  {g.items.map((e) => (
                    <button
                      key={e.id}
                      type="button"
                      className={`fin-row ${editing?.id === e.id ? "editing" : ""}`}
                      onClick={() => {
                        setEditing(e);
                        window.scrollTo({ top: Math.max(0, (document.querySelector(".fin-form")?.getBoundingClientRect().top ?? 0) + window.scrollY - 90), behavior: "smooth" });
                      }}
                      title="눌러서 고치기"
                    >
                      <span className={`fin-cat ${e.kind}`}>{e.category}</span>
                      <span className="fin-row-who">
                        {e.person || <span className="dim">—</span>}
                        {e.memo && <small>{e.memo}</small>}
                      </span>
                      <span className="fin-row-method">{e.method ?? ""}</span>
                      <span className={`fin-amt ${e.kind}`}>
                        {e.kind === "income" ? "+" : "−"}
                        {won(e.amount)}
                      </span>
                    </button>
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>

        <aside className="fin-side" aria-label="항목별 합계">
          {(["income", "expense"] as const).map((k) => {
            const list = monthTotals[k];
            const max = Math.max(1, ...list.map((x) => x.total));
            const sum = k === "income" ? income : expense;
            return (
              <div key={k} className="fin-side-box">
                <div className="fin-side-head">
                  <b>{KIND_LABEL[k]}</b>
                  <span>{won(sum)}원</span>
                </div>
                {list.length === 0 ? (
                  <p className="fin-side-empty">아직 없어요</p>
                ) : (
                  <ul>
                    {list.map((x) => (
                      <li key={x.category}>
                        <button type="button" onClick={() => setQuery(x.category)} title={`${x.category}만 보기`}>
                          <span className="lbl">{x.category}</span>
                          <span className="val">{won(x.total)}</span>
                          <span className="bar">
                            <i className={k} style={{ width: `${(x.total / max) * 100}%` }} />
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </aside>
      </div>

      {toast && (
        <div className="fin-toast" role="status">
          <span>{toast.text}</span>
          {toast.undo && (
            <button type="button" onClick={() => void toast.undo?.()}>
              되돌리기
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function EntryForm({
  month,
  categories,
  saints,
  editing,
  onSaved,
  onCancel,
  onDelete,
}: {
  month: string;
  categories: FinanceCategories;
  saints: ChurchSaint[];
  editing: FinanceEntry | null;
  onSaved: (msg: string) => Promise<void>;
  onCancel: () => void;
  onDelete?: () => void;
}) {
  const [d, setD] = useState<Draft>(() =>
    editing
      ? {
          kind: editing.kind,
          date: editing.date,
          category: editing.category,
          amount: String(editing.amount),
          person: editing.person ?? "",
          method: editing.method ?? "",
          memo: editing.memo ?? "",
        }
      : { kind: "income", date: defaultDate(month), category: categories.income[0]?.name ?? "", amount: "", person: "", method: "현금", memo: "" },
  );
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");
  const [newCat, setNewCat] = useState<string | null>(null);
  const personRef = useRef<HTMLInputElement>(null);
  const amountRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editing) amountRef.current?.focus();
  }, [editing]);

  // 같은 이름이 하나뿐인 성도만 자동으로 연결한다(동명이인은 이름만 남긴다).
  const saintIdFor = (name: string): number | null => {
    const hits = saints.filter((s) => s.name === name.trim());
    return hits.length === 1 ? hits[0].id : null;
  };

  const cats = categories[d.kind];
  const catNames = cats.map((c) => c.name);
  const chips = d.category && !catNames.includes(d.category) ? [...catNames, d.category] : catNames;

  function setKind(kind: FinanceKind) {
    if (kind === d.kind) return;
    setD({ ...d, kind, category: categories[kind][0]?.name ?? "", method: d.method });
    setNewCat(null);
  }

  async function submit() {
    const amount = Number(d.amount);
    const category = (newCat ?? d.category).trim();
    if (!category) return setErr("항목을 골라 주세요.");
    if (!amount) {
      amountRef.current?.focus();
      return setErr("금액을 적어 주세요.");
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date)) return setErr("날짜를 골라 주세요.");
    const input: FinanceEntryInput = {
      kind: d.kind,
      date: d.date,
      category,
      amount,
      person: d.person.trim() || null,
      saintId: d.person.trim() ? saintIdFor(d.person) : null,
      method: d.method || null,
      memo: d.memo.trim() || null,
    };
    setSaving(true);
    setErr("");
    try {
      if (editing) {
        await onchurchFinance.update(editing.id, input);
        await onSaved("고쳤어요.");
      } else {
        await onchurchFinance.create(input);
        // 다음 줄: 구분·날짜·항목·방법은 그대로 두고 이름부터 다시 적는다.
        setD({ ...d, category, amount: "", person: "", memo: "" });
        setNewCat(null);
        personRef.current?.focus();
        await onSaved(`${category} ${won(amount)}원을 적었어요.`);
      }
    } catch (e) {
      setErr(errText(e, "적지 못했어요."));
    } finally {
      setSaving(false);
    }
  }

  const onEnter = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void submit();
    } else if (e.key === "Escape" && editing) {
      onCancel();
    }
  };

  const amountNum = Number(d.amount || 0);

  return (
    <div className={`fin-form ${d.kind} ${editing ? "is-editing" : ""}`}>
      <div className="fin-form-top">
        <div className="fin-kind" role="group" aria-label="수입 또는 지출">
          {(["income", "expense"] as const).map((k) => (
            <button key={k} type="button" className={`${k} ${d.kind === k ? "on" : ""}`} aria-pressed={d.kind === k} onClick={() => setKind(k)}>
              {KIND_LABEL[k]}
            </button>
          ))}
        </div>
        {editing ? <span className="fin-form-note">고치는 중 · Esc 로 그만두기</span> : <span className="fin-form-note">Enter 를 누르면 바로 적고 다음 줄로 넘어가요</span>}
      </div>

      <div className="fin-chips" role="group" aria-label="항목">
        {chips.map((name) => (
          <button
            key={name}
            type="button"
            className={newCat === null && d.category === name ? "on" : ""}
            onClick={() => {
              setD({ ...d, category: name });
              setNewCat(null);
              personRef.current?.focus();
            }}
          >
            {name}
          </button>
        ))}
        {newCat === null ? (
          <button type="button" className="add" onClick={() => setNewCat("")}>
            + 새 항목
          </button>
        ) : (
          <input
            autoFocus
            className="fin-newcat"
            value={newCat}
            maxLength={40}
            placeholder="새 항목 이름"
            onChange={(e) => setNewCat(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") setNewCat(null);
              else if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                e.preventDefault();
                if (newCat.trim()) personRef.current?.focus();
              }
            }}
            aria-label="새 항목 이름"
          />
        )}
      </div>

      <div className="fin-fields">
        <label className="f-date">
          <span>날짜</span>
          <input type="date" value={d.date} onChange={(e) => setD({ ...d, date: e.target.value })} onKeyDown={onEnter} />
        </label>
        <label className="f-person">
          <span>{d.kind === "income" ? "헌금자" : "거래처 · 받는 곳"}</span>
          <input
            ref={personRef}
            list="fin-saints"
            value={d.person}
            maxLength={80}
            placeholder={d.kind === "income" ? "이름 (무명이면 비워 두기)" : "예) 한국전력"}
            onChange={(e) => setD({ ...d, person: e.target.value })}
            onKeyDown={onEnter}
          />
        </label>
        <label className="f-amount">
          <span>금액</span>
          <div className="fin-amount-input">
            <input
              ref={amountRef}
              inputMode="numeric"
              value={d.amount ? won(Number(d.amount)) : ""}
              placeholder="0"
              onChange={(e) => setD({ ...d, amount: digitsOnly(e.target.value) })}
              onKeyDown={onEnter}
            />
            <i>원</i>
          </div>
        </label>
        <label className="f-method">
          <span>방법</span>
          <select value={d.method} onChange={(e) => setD({ ...d, method: e.target.value as FinanceMethod | "" })} onKeyDown={onEnter}>
            <option value="">—</option>
            {FINANCE_METHODS.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </label>
        <label className="f-memo">
          <span>메모</span>
          <input value={d.memo} maxLength={500} placeholder="선택" onChange={(e) => setD({ ...d, memo: e.target.value })} onKeyDown={onEnter} />
        </label>
        <div className="f-actions">
          {editing && onDelete && (
            <button type="button" className="btn btn-ghost fin-del" onClick={onDelete} disabled={saving}>
              지우기
            </button>
          )}
          {editing && (
            <button type="button" className="btn btn-ghost" onClick={onCancel} disabled={saving}>
              취소
            </button>
          )}
          <button type="button" className="btn btn-primary" onClick={() => void submit()} disabled={saving}>
            {saving ? "적는 중…" : editing ? "저장" : "적기"}
          </button>
        </div>
      </div>

      <div className="fin-quick" aria-label="금액 빠르게 더하기">
        {[10000, 50000, 100000, 1000000].map((n) => (
          <button key={n} type="button" onClick={() => setD({ ...d, amount: String(amountNum + n) })}>
            +{n >= 10000 ? `${n / 10000}만` : won(n)}
          </button>
        ))}
        {d.amount && (
          <button type="button" className="clear" onClick={() => setD({ ...d, amount: "" })}>
            지우기
          </button>
        )}
      </div>

      {err && <div className="fin-err">{err}</div>}

      <datalist id="fin-saints">
        {saints.map((s) => (
          <option key={s.id} value={s.name}>
            {s.position ?? ""}
          </option>
        ))}
      </datalist>
    </div>
  );
}

function Settings({
  categories,
  openingBalance,
  onChanged,
}: {
  categories: FinanceCategories;
  openingBalance: number;
  onChanged: (c?: FinanceCategories, openingBalance?: number) => void;
}) {
  const [names, setNames] = useState<Record<FinanceKind, string>>({ income: "", expense: "" });
  const [ob, setOb] = useState(String(Math.abs(openingBalance) || ""));
  const [obNeg, setObNeg] = useState(openingBalance < 0);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  async function add(kind: FinanceKind) {
    const name = names[kind].trim();
    if (!name) return;
    setBusy(true);
    setMsg("");
    try {
      onChanged(await onchurchFinance.addCategory(kind, name));
      setNames({ ...names, [kind]: "" });
    } catch (e) {
      setMsg(errText(e, "더하지 못했어요."));
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: number) {
    setBusy(true);
    setMsg("");
    try {
      onChanged(await onchurchFinance.removeCategory(id));
    } catch (e) {
      setMsg(errText(e, "빼지 못했어요."));
    } finally {
      setBusy(false);
    }
  }

  async function saveOb() {
    const v = Number(ob || 0) * (obNeg ? -1 : 1);
    setBusy(true);
    setMsg("");
    try {
      const r = await onchurchFinance.setOpeningBalance(v);
      onChanged(undefined, r.openingBalance);
      setMsg("처음 잔액을 저장했어요.");
    } catch (e) {
      setMsg(errText(e, "저장하지 못했어요."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fin-settings">
      {(["income", "expense"] as const).map((k) => (
        <div key={k} className="fin-settings-col">
          <h4>{KIND_LABEL[k]} 항목</h4>
          <div className="sm-chips">
            {categories[k].map((c) => (
              <span key={c.id} className="sm-chip">
                {c.name}
                <button type="button" aria-label={`${c.name} 항목 빼기`} onClick={() => void remove(c.id)} disabled={busy}>
                  ×
                </button>
              </span>
            ))}
          </div>
          <div className="sm-row-inline">
            <input
              className="sm-input"
              value={names[k]}
              maxLength={40}
              placeholder={k === "income" ? "예) 부활절헌금" : "예) 차량유지비"}
              onChange={(e) => setNames({ ...names, [k]: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void add(k);
                }
              }}
              aria-label={`새 ${KIND_LABEL[k]} 항목`}
            />
            <button type="button" className="btn btn-secondary" onClick={() => void add(k)} disabled={busy || !names[k].trim()}>
              더하기
            </button>
          </div>
        </div>
      ))}
      <div className="fin-settings-col">
        <h4>장부 처음 잔액</h4>
        <p className="sm-hint">장부를 처음 쓰기 시작할 때 통장·금고에 있던 돈이에요. 항목을 빼도 이미 적은 내역은 그대로예요.</p>
        <div className="sm-row-inline">
          <label className="fin-neg">
            <input type="checkbox" checked={obNeg} onChange={(e) => setObNeg(e.target.checked)} /> 마이너스
          </label>
          <div className="fin-amount-input">
            <input inputMode="numeric" value={ob ? won(Number(ob)) : ""} placeholder="0" onChange={(e) => setOb(digitsOnly(e.target.value))} aria-label="처음 잔액" />
            <i>원</i>
          </div>
          <button type="button" className="btn btn-secondary" onClick={() => void saveOb()} disabled={busy}>
            저장
          </button>
        </div>
      </div>
      {msg && <div className="fin-settings-msg">{msg}</div>}
      <Viewers />
    </div>
  );
}

/** 재정 장부를 볼 사람 — 교회 대표에게만 보인다. 대표는 늘 볼 수 있고, 고른 관리자만 함께 본다. */
function Viewers() {
  const [admins, setAdmins] = useState<ChurchMember[] | null>(null);
  const [ids, setIds] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    let cancelled = false;
    Promise.all([onchurchFinance.access(), onchurchChurchMember.listMine()])
      .then(([a, members]) => {
        if (cancelled || !a.isOwner) return;
        setIds(a.viewerIds);
        setAdmins(members.filter((m) => m.churchRole === "admin"));
      })
      .catch(() => { /* 못 불러오면 칸을 보이지 않는다 */ });
    return () => { cancelled = true; };
  }, []);

  if (!admins) return null;

  async function toggle(id: number, on: boolean) {
    const next = on ? [...ids, id] : ids.filter((x) => x !== id);
    setBusy(true);
    setMsg("");
    try {
      const r = await onchurchFinance.setViewers(next);
      setIds(r.viewerIds);
    } catch (e) {
      setMsg(errText(e, "저장하지 못했어요."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fin-settings-col fin-viewers">
      <h4>재정 관리를 볼 수 있는 사람</h4>
      <p className="sm-hint">교회 대표는 늘 볼 수 있어요. 고른 사람만 함께 보고 적을 수 있고, 다른 관리자에게는 재정 관리 메뉴가 보이지 않아요.</p>
      {admins.length === 0 ? (
        <p className="sm-hint">아직 관리자가 없어요. 성도관리 › 홈페이지 회원에서 관리자로 올린 회원을 여기서 고를 수 있어요.</p>
      ) : (
        <div className="fin-viewers-list">
          {admins.map((m) => (
            <label key={m.id} className="fin-viewer">
              <input type="checkbox" checked={ids.includes(m.id)} disabled={busy} onChange={(e) => void toggle(m.id, e.target.checked)} />
              <span>{m.name}</span>
              <small>{m.loginId}</small>
            </label>
          ))}
        </div>
      )}
      {msg && <div className="fin-settings-msg">{msg}</div>}
    </div>
  );
}

// ───────────────────────── 연간 보고 ─────────────────────────

function Report({ year, setYear }: { year: number; setYear: (y: number) => void }) {
  const [data, setData] = useState<FinanceReport | null>(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    let alive = true;
    onchurchFinance
      .report(year)
      .then((r) => alive && (setData(r), setErr("")))
      .catch((e) => alive && setErr(errText(e, "보고서를 불러오지 못했어요.")));
    return () => {
      alive = false;
    };
  }, [year]);

  const view = useMemo(() => {
    if (!data || data.year !== year) return null;
    const sum = (kind: FinanceKind) => {
      const months = Array(12).fill(0) as number[];
      for (const r of data.rows) if (r.kind === kind) r.months.forEach((v, i) => (months[i] += v));
      return { months, total: months.reduce((a, b) => a + b, 0) };
    };
    const inc = sum("income");
    const exp = sum("expense");
    const net = inc.months.map((v, i) => v - exp.months[i]);
    const balance: number[] = [];
    net.reduce((acc, v, i) => (balance[i] = acc + v), data.carryIn);
    return { inc, exp, net, balance, rows: data.rows };
  }, [data, year]);

  function exportYear() {
    if (!view || !data) return;
    const head = ["구분", "항목", ...Array.from({ length: 12 }, (_, i) => `${i + 1}월`), "합계"];
    const rows: (string | number)[][] = [head, ["", `${year}년 1월 1일 잔액`, ...Array(12).fill(""), data.carryIn]];
    for (const k of ["income", "expense"] as const) {
      for (const r of view.rows.filter((x) => x.kind === k)) rows.push([KIND_LABEL[k], r.category, ...r.months, r.total]);
      const s = k === "income" ? view.inc : view.exp;
      rows.push([KIND_LABEL[k], `${KIND_LABEL[k]} 합계`, ...s.months, s.total]);
    }
    rows.push(["", "수입 − 지출", ...view.net, view.inc.total - view.exp.total]);
    rows.push(["", "달 말 잔액", ...view.balance, view.balance[11]]);
    downloadCsv(`재정보고_${year}.csv`, rows);
  }

  const months = Array.from({ length: 12 }, (_, i) => i);
  const cell = (v: number) => (v === 0 ? <span className="dim">·</span> : won(v));

  return (
    <div className="fin-body">
      <div className="fin-bar">
        <Stepper label={`${year}년`} onPrev={() => setYear(year - 1)} onNext={() => setYear(year + 1)} />
        <div className="fin-bar-end">
          <button type="button" className="btn btn-ghost btn-sm" onClick={exportYear} disabled={!view}>
            엑셀로 받기
          </button>
        </div>
      </div>
      {err && <div className="phone-msg phone-msg-error">{err}</div>}
      {!view ? (
        <p className="sm-loading">불러오는 중...</p>
      ) : (
        <>
          <div className="fin-cards">
            <div className="fin-card">
              <span>1월 1일 잔액</span>
              <b className={data!.carryIn < 0 ? "neg" : ""}>{signedWon(data!.carryIn)}</b>
            </div>
            <div className="fin-card income">
              <span>{year}년 수입</span>
              <b>+{won(view.inc.total)}</b>
            </div>
            <div className="fin-card expense">
              <span>{year}년 지출</span>
              <b>−{won(view.exp.total)}</b>
            </div>
            <div className="fin-card total">
              <span>12월 말 잔액</span>
              <b className={view.balance[11] < 0 ? "neg" : ""}>{signedWon(view.balance[11])}</b>
            </div>
          </div>
          <div className="fin-report-wrap">
            <table className="fin-report">
              <thead>
                <tr>
                  <th className="sticky">항목</th>
                  {months.map((i) => (
                    <th key={i}>{i + 1}월</th>
                  ))}
                  <th className="tot">합계</th>
                </tr>
              </thead>
              <tbody>
                {(["income", "expense"] as const).map((k) => {
                  const rows = view.rows.filter((r) => r.kind === k);
                  const s = k === "income" ? view.inc : view.exp;
                  return [
                    <tr key={`${k}-h`} className={`grp ${k}`}>
                      <th className="sticky" colSpan={14}>
                        {KIND_LABEL[k]}
                      </th>
                    </tr>,
                    ...rows.map((r) => (
                      <tr key={`${k}-${r.category}`}>
                        <th className="sticky">{r.category}</th>
                        {r.months.map((v, i) => (
                          <td key={i}>{cell(v)}</td>
                        ))}
                        <td className="tot">{won(r.total)}</td>
                      </tr>
                    )),
                    rows.length === 0 && (
                      <tr key={`${k}-e`}>
                        <th className="sticky dim">적은 내용 없음</th>
                        <td colSpan={13} />
                      </tr>
                    ),
                    <tr key={`${k}-s`} className={`sum ${k}`}>
                      <th className="sticky">{KIND_LABEL[k]} 합계</th>
                      {s.months.map((v, i) => (
                        <td key={i}>{cell(v)}</td>
                      ))}
                      <td className="tot">{won(s.total)}</td>
                    </tr>,
                  ];
                })}
                <tr className="net">
                  <th className="sticky">수입 − 지출</th>
                  {view.net.map((v, i) => (
                    <td key={i} className={v < 0 ? "neg" : ""}>
                      {v === 0 ? <span className="dim">·</span> : signedWon(v)}
                    </td>
                  ))}
                  <td className={`tot ${view.inc.total - view.exp.total < 0 ? "neg" : ""}`}>{signedWon(view.inc.total - view.exp.total)}</td>
                </tr>
                <tr className="bal">
                  <th className="sticky">달 말 잔액</th>
                  {view.balance.map((v, i) => (
                    <td key={i} className={v < 0 ? "neg" : ""}>
                      {signedWon(v)}
                    </td>
                  ))}
                  <td className="tot" />
                </tr>
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

// ───────────────────────── 헌금자별 ─────────────────────────

function Givers({ year, setYear }: { year: number; setYear: (y: number) => void }) {
  const [items, setItems] = useState<FinanceGiver[] | null>(null);
  const [loadedYear, setLoadedYear] = useState<number | null>(null);
  const [err, setErr] = useState("");
  const [query, setQuery] = useState("");

  useEffect(() => {
    let alive = true;
    onchurchFinance
      .givers(year)
      .then((r) => {
        if (!alive) return;
        setItems(r);
        setLoadedYear(year);
        setErr("");
      })
      .catch((e) => alive && setErr(errText(e, "헌금자 목록을 불러오지 못했어요.")));
    return () => {
      alive = false;
    };
  }, [year]);

  const list = useMemo(() => {
    const q = query.trim();
    return (items ?? []).filter((g) => !q || g.person.includes(q));
  }, [items, query]);
  const total = list.reduce((s, g) => s + g.total, 0);

  return (
    <div className="fin-body">
      <div className="fin-bar">
        <Stepper label={`${year}년`} onPrev={() => setYear(year - 1)} onNext={() => setYear(year + 1)} />
        <div className="fin-bar-end">
          <SmSearch value={query} onChange={setQuery} placeholder="이름으로 찾기" />
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={!items?.length}
            onClick={() =>
              downloadCsv(`헌금자별_${year}.csv`, [
                ["이름", "성도 명부", "횟수", "합계"],
                ...(items ?? []).map((g) => [g.person, g.saintId ? "연결" : "", g.count, g.total]),
              ])
            }
          >
            엑셀로 받기
          </button>
        </div>
      </div>
      <p className="fin-hint">이름을 적은 수입만 모았어요. 연말 기부금 영수증을 만들 때 쓰세요. 성도 명부와 이름이 같으면 자동으로 연결돼요.</p>
      {err && <div className="phone-msg phone-msg-error">{err}</div>}
      {items === null || loadedYear !== year ? (
        <p className="sm-loading">불러오는 중...</p>
      ) : list.length === 0 ? (
        <div className="fin-empty">{items.length === 0 ? `${year}년에 이름을 적은 헌금이 없어요.` : "찾는 이름이 없어요."}</div>
      ) : (
        <div className="sm-table-wrap">
          <table className="sm-table fin-givers">
            <thead>
              <tr>
                <th>이름</th>
                <th className="end">횟수</th>
                <th className="end">합계</th>
              </tr>
            </thead>
            <tbody>
              {list.map((g) => (
                <tr key={`${g.saintId ?? "n"}-${g.person}`}>
                  <td>
                    {g.person}
                    {g.saintId && <span className="sm-pill" style={{ marginLeft: 8 }}>성도</span>}
                  </td>
                  <td className="end num">{g.count}회</td>
                  <td className="end num">
                    <b>{won(g.total)}</b>원
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td>{list.length}명</td>
                <td />
                <td className="end num">
                  <b>{won(total)}</b>원
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  );
}
