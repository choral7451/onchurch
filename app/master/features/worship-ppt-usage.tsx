"use client";

import { useEffect, useState } from "react";
import { ApiError, onchurchMasterWorshipPpt, type WorshipPptChurchUsage, type WorshipPptFailure } from "@/lib/api-client";

// 일반 교회의 월 주보 올림 한도(서버 OnchurchExtractWorshipOrderUseCase 와 같다)
const MONTHLY_LIMIT = 10;

const fmt = (iso: string) => new Date(iso).toLocaleString("ko-KR", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Seoul" });

function Count({ value, unit = "회", tone = "default" }: { value: number; unit?: string; tone?: "default" | "bad" }) {
  if (value <= 0) return <span className="text-gray-300">0{unit}</span>;
  return <span className={tone === "bad" ? "font-semibold text-red-600" : "font-semibold text-gray-900"}>{value.toLocaleString()}{unit}</span>;
}

function Stat({ label, value, unit, tone }: { label: string; value: number; unit: string; tone?: "bad" }) {
  return (
    <div className="rounded-lg border border-gray-200 bg-white px-4 py-3">
      <div className="text-xs text-gray-500">{label}</div>
      <div className={`mt-1 text-2xl font-bold tabular-nums ${tone === "bad" && value > 0 ? "text-red-600" : "text-gray-900"}`}>
        {value.toLocaleString()}<span className="ml-0.5 text-sm font-semibold text-gray-400">{unit}</span>
      </div>
    </div>
  );
}

// 교회별 주보 → PPT 사용 현황. 한 번이라도 쓴 교회만 최근에 쓴 순서로 보여 준다.
export function WorshipPptUsageFeature() {
  const [items, setItems] = useState<WorshipPptChurchUsage[] | null>(null);
  const [failures, setFailures] = useState<WorshipPptFailure[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    onchurchMasterWorshipPpt
      .listUsage()
      .then((res) => {
        if (cancelled) return;
        setItems(res.items);
        setFailures(res.failures ?? []);
      })
      .catch((e) => { if (!cancelled) setError(e instanceof ApiError ? e.message : "사용 현황을 불러오지 못했습니다."); });
    return () => { cancelled = true; };
  }, []);

  const month = items?.reduce(
    (sum, c) => ({ uploads: sum.uploads + c.analyzedThisMonth, files: sum.files + c.createdThisMonth, failed: sum.failed + c.failedThisMonth, churches: sum.churches + (c.analyzedThisMonth + c.createdThisMonth > 0 ? 1 : 0) }),
    { uploads: 0, files: 0, failed: 0, churches: 0 },
  );

  return (
    <div>
      <h2 className="text-xl font-bold text-gray-900">PPT 사용 현황</h2>
      <p className="mt-1 text-sm text-gray-500">
        교회가 주보를 올리면 서버가 예배 순서를 읽어 PPT까지 만듭니다. 주보 한 장에 예배가 여럿이면 PPT 파일도 여럿 나옵니다.
        {items && <span className="ml-1 text-gray-400">(사용한 교회 {items.length}곳)</span>}
      </p>
      <p className="mt-1 text-xs text-gray-400">
        일반 교회는 한 달에 주보 {MONTHLY_LIMIT}번까지 올릴 수 있고, 만들지 못해도 1번으로 셉니다. 실패 횟수는 2026년 12월 14일부터 셉니다.
      </p>

      <div className="mt-4">
        {error && <div role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
        {!error && !items && <p className="text-sm text-gray-500">불러오는 중…</p>}
        {items?.length === 0 && <p className="text-sm text-gray-500">아직 사용한 교회가 없습니다.</p>}

        {month && items && items.length > 0 && (
          <>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <Stat label="이번 달 쓴 교회" value={month.churches} unit="곳" />
              <Stat label="이번 달 올린 주보" value={month.uploads} unit="번" />
              <Stat label="이번 달 만든 PPT" value={month.files} unit="개" />
              <Stat label="이번 달 만들지 못함" value={month.failed} unit="번" tone="bad" />
            </div>

            <div className="mt-4 overflow-x-auto rounded-lg border border-gray-200 bg-white">
              <table className="w-full min-w-[860px] border-collapse text-sm">
                <thead>
                  <tr className="border-b border-gray-200 bg-gray-50 text-left text-xs font-semibold text-gray-500 [&>th]:whitespace-nowrap [&>th]:px-4 [&>th]:py-3">
                    <th rowSpan={2}>교회이름</th>
                    <th colSpan={3} className="border-l border-gray-200 text-center">이번 달</th>
                    <th colSpan={3} className="border-l border-gray-200 text-center">전체</th>
                    <th rowSpan={2} className="border-l border-gray-200">마지막 사용</th>
                  </tr>
                  <tr className="border-b border-gray-200 bg-gray-50 text-right text-xs font-semibold text-gray-500 [&>th]:whitespace-nowrap [&>th]:px-4 [&>th]:pb-3">
                    <th className="border-l border-gray-200">주보 올림</th>
                    <th>만든 PPT</th>
                    <th>실패</th>
                    <th className="border-l border-gray-200">주보 올림</th>
                    <th>만든 PPT</th>
                    <th>실패</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((c) => {
                    const full = !c.isTest && c.analyzedThisMonth >= MONTHLY_LIMIT;
                    return (
                      <tr key={c.churchId} className="border-b border-gray-100 last:border-0 [&>td]:whitespace-nowrap [&>td]:px-4 [&>td]:py-3">
                        <td>
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-gray-900">{c.churchName ?? `삭제된 교회 (#${c.churchId})`}</span>
                            {c.isTest && <span className="rounded bg-gray-100 px-1.5 py-0.5 text-[11px] font-semibold text-gray-500">테스트</span>}
                          </div>
                          {c.slug && <div className="mt-0.5 text-xs text-gray-400">{c.slug}.everychurch.co.kr</div>}
                        </td>
                        <td className="border-l border-gray-100 text-right tabular-nums">
                          <Count value={c.analyzedThisMonth} unit="번" />
                          {!c.isTest && <span className={full ? "ml-0.5 text-xs font-semibold text-amber-600" : "ml-0.5 text-xs text-gray-400"}> / {MONTHLY_LIMIT}</span>}
                        </td>
                        <td className="text-right tabular-nums"><Count value={c.createdThisMonth} unit="개" /></td>
                        <td className="text-right tabular-nums"><Count value={c.failedThisMonth} unit="번" tone="bad" /></td>
                        <td className="border-l border-gray-100 text-right tabular-nums"><Count value={c.analyzedTotal} unit="번" /></td>
                        <td className="text-right tabular-nums"><Count value={c.createdTotal} unit="개" /></td>
                        <td className="text-right tabular-nums"><Count value={c.failedTotal} unit="번" tone="bad" /></td>
                        <td className="border-l border-gray-100 text-gray-700">{fmt(c.lastUsedAt)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}

        {failures.length > 0 && (
          <section className="mt-8">
            <h3 className="text-base font-bold text-gray-900">최근 만들지 못한 PPT</h3>
            <p className="mt-1 text-xs text-gray-400">교회에 보여 준 이유입니다. 교회가 목록에서 지운 작업은 빠집니다. 최근 20건.</p>
            <div className="mt-3 overflow-x-auto rounded-lg border border-gray-200 bg-white">
              <table className="w-full min-w-[760px] border-collapse text-sm">
                <thead>
                  <tr className="border-b border-gray-200 bg-gray-50 text-left text-xs font-semibold text-gray-500 [&>th]:whitespace-nowrap [&>th]:px-4 [&>th]:py-3">
                    <th>시각</th>
                    <th>교회</th>
                    <th>주보 파일</th>
                    <th>이유</th>
                  </tr>
                </thead>
                <tbody>
                  {failures.map((f) => (
                    <tr key={f.jobId} className="border-b border-gray-100 align-top last:border-0 [&>td]:px-4 [&>td]:py-3">
                      <td className="whitespace-nowrap text-gray-700">{fmt(f.createdAt)}</td>
                      <td className="whitespace-nowrap font-semibold text-gray-900">{f.churchName ?? `삭제된 교회 (#${f.churchId})`}</td>
                      <td className="max-w-[220px] truncate text-gray-700" title={f.bulletinName}>{f.bulletinName}</td>
                      <td className="text-gray-600">{f.error ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
