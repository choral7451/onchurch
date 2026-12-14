"use client";

import { useEffect, useState } from "react";
import { ApiError, onchurchMasterWorshipPpt, type WorshipPptChurchUsage, type WorshipPptFailure } from "@/lib/api-client";

// 일반 교회의 월 주보 올림 한도(서버 OnchurchExtractWorshipOrderUseCase 와 같다)
const MONTHLY_LIMIT = 10;

const time = (iso: string) => new Date(iso).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Seoul" });

function Stat({ label, value, unit, tone }: { label: string; value: number; unit: string; tone?: "bad" }) {
  return (
    <div className="rounded-xl border border-gray-200 bg-white px-5 py-4">
      <div className="text-sm text-gray-500">{label}</div>
      <div className={`mt-1 text-3xl font-bold tabular-nums ${tone === "bad" && value > 0 ? "text-red-600" : "text-gray-900"}`}>
        {value.toLocaleString()}
        <span className="ml-1 text-base font-medium text-gray-400">{unit}</span>
      </div>
    </div>
  );
}

// 교회별 주보 → PPT 사용 현황. 주보 한 번 올림 = PPT 만들기 한 번.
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
    (sum, c) => ({
      churches: sum.churches + (c.uploadsThisMonth > 0 ? 1 : 0),
      made: sum.made + c.uploadsThisMonth,
      failed: sum.failed + c.failedThisMonth,
    }),
    { churches: 0, made: 0, failed: 0 },
  );

  return (
    <div className="max-w-4xl">
      <h2 className="text-xl font-bold text-gray-900">PPT 사용 현황</h2>
      <p className="mt-1 text-sm text-gray-500">주보를 올려 PPT를 만든 횟수입니다. 일반 교회는 한 달에 {MONTHLY_LIMIT}번까지 만들 수 있어요.</p>

      {error && <div role="alert" className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
      {!error && !items && <p className="mt-4 text-sm text-gray-500">불러오는 중…</p>}
      {items?.length === 0 && <p className="mt-4 text-sm text-gray-500">아직 사용한 교회가 없습니다.</p>}

      {month && items && items.length > 0 && (
        <>
          <div className="mt-5 grid grid-cols-3 gap-3">
            <Stat label="이번 달 쓴 교회" value={month.churches} unit="곳" />
            <Stat label="이번 달 PPT 만들기" value={month.made} unit="번" />
            <Stat label="이번 달 실패" value={month.failed} unit="번" tone="bad" />
          </div>

          <div className="mt-5 overflow-x-auto rounded-xl border border-gray-200 bg-white">
            <table className="w-full min-w-[600px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-gray-200 text-left text-xs font-medium text-gray-500 [&>th]:px-5 [&>th]:py-3">
                  <th>교회</th>
                  <th className="text-right">이번 달</th>
                  <th className="text-right">전체</th>
                  <th className="text-right">마지막 사용</th>
                </tr>
              </thead>
              <tbody>
                {items.map((c) => {
                  const full = !c.isTest && c.uploadsThisMonth >= MONTHLY_LIMIT;
                  return (
                    <tr key={c.churchId} className="border-b border-gray-100 last:border-0 [&>td]:px-5 [&>td]:py-3.5">
                      <td>
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-gray-900">{c.churchName ?? `삭제된 교회 (#${c.churchId})`}</span>
                          {c.isTest && <span className="rounded bg-gray-100 px-1.5 py-0.5 text-[11px] font-medium text-gray-500">테스트</span>}
                          {c.working > 0 && <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[11px] font-medium text-blue-600">만드는 중</span>}
                        </div>
                        {c.slug && <div className="mt-0.5 text-xs text-gray-400">{c.slug}.everychurch.co.kr</div>}
                      </td>
                      <td className="whitespace-nowrap text-right tabular-nums">
                        <span className={c.uploadsThisMonth > 0 ? "text-base font-semibold text-gray-900" : "text-gray-300"}>{c.uploadsThisMonth}번</span>
                        {!c.isTest && <span className={full ? "font-semibold text-amber-600" : "text-gray-400"}> / {MONTHLY_LIMIT}</span>}
                        {c.failedThisMonth > 0 && <div className="text-xs font-medium text-red-600">실패 {c.failedThisMonth}</div>}
                      </td>
                      <td className="whitespace-nowrap text-right tabular-nums text-gray-600">
                        {c.uploadsTotal}번
                        {c.failedTotal > 0 && <div className="text-xs text-red-500">실패 {c.failedTotal}</div>}
                      </td>
                      <td className="whitespace-nowrap text-right text-gray-500">{time(c.lastUsedAt)}</td>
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
          <h3 className="text-base font-bold text-gray-900">최근 실패</h3>
          <ul className="mt-3 divide-y divide-gray-100 rounded-xl border border-gray-200 bg-white">
            {failures.map((f) => (
              <li key={f.jobId} className="px-5 py-3">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="font-semibold text-gray-900">{f.churchName ?? `삭제된 교회 (#${f.churchId})`}</span>
                  <span className="shrink-0 text-xs text-gray-400">{time(f.createdAt)}</span>
                </div>
                <p className="mt-0.5 text-sm text-gray-600">{f.error ?? "이유 없음"}</p>
                <p className="mt-0.5 truncate text-xs text-gray-400" title={f.bulletinName}>{f.bulletinName}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
