"use client";

import { useEffect, useState } from "react";
import { ApiError, onchurchMasterWorshipPpt, type WorshipPptChurchUsage } from "@/lib/api-client";

function Count({ value }: { value: number }) {
  return <span className={value > 0 ? "font-semibold text-gray-900" : "text-gray-400"}>{value.toLocaleString()}회</span>;
}

// 교회별 예배 PPT 사용 횟수. 한 번이라도 쓴 교회만 최근에 쓴 순서로 보여 준다.
export function WorshipPptUsageFeature() {
  const [items, setItems] = useState<WorshipPptChurchUsage[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    onchurchMasterWorshipPpt
      .listUsage()
      .then((res) => { if (!cancelled) setItems(res.items); })
      .catch((e) => { if (!cancelled) setError(e instanceof ApiError ? e.message : "사용 현황을 불러오지 못했습니다."); });
    return () => { cancelled = true; };
  }, []);

  return (
    <div>
      <h2 className="text-xl font-bold text-gray-900">PPT 사용 현황</h2>
      <p className="mt-1 text-sm text-gray-500">
        교회별로 예배 PPT를 만든 횟수와 주보를 분석한 횟수입니다.
        {items && <span className="ml-1 text-gray-400">(사용한 교회 {items.length}곳)</span>}
      </p>
      <p className="mt-1 text-xs text-gray-400">
        PPT 생성은 2026년 12월 1일 기록을 시작한 뒤부터 셉니다. 주보 분석은 실패한 분석도 포함합니다.
      </p>

      <div className="mt-4">
        {error && <div role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
        {!error && !items && <p className="text-sm text-gray-500">불러오는 중…</p>}
        {items?.length === 0 && <p className="text-sm text-gray-500">아직 사용한 교회가 없습니다.</p>}
        {items && items.length > 0 && (
          <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
            <table className="w-full min-w-[760px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-gray-200 bg-gray-50 text-left text-xs font-semibold text-gray-500 [&>th]:whitespace-nowrap [&>th]:px-4 [&>th]:py-3">
                  <th>교회이름</th>
                  <th className="text-right">PPT 생성 (이번 달)</th>
                  <th className="text-right">PPT 생성 (전체)</th>
                  <th className="text-right">주보 분석 (이번 달)</th>
                  <th className="text-right">주보 분석 (전체)</th>
                  <th>마지막 사용</th>
                </tr>
              </thead>
              <tbody>
                {items.map((c) => (
                  <tr key={c.churchId} className="border-b border-gray-100 last:border-0 [&>td]:whitespace-nowrap [&>td]:px-4 [&>td]:py-3">
                    <td>
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold text-gray-900">{c.churchName ?? `삭제된 교회 (#${c.churchId})`}</span>
                        {c.isTest && <span className="rounded bg-gray-100 px-1.5 py-0.5 text-[11px] font-semibold text-gray-500">테스트</span>}
                      </div>
                      {c.slug && <div className="mt-0.5 text-xs text-gray-400">{c.slug}.everychurch.co.kr</div>}
                    </td>
                    <td className="text-right tabular-nums"><Count value={c.createdThisMonth} /></td>
                    <td className="text-right tabular-nums"><Count value={c.createdTotal} /></td>
                    <td className="text-right tabular-nums"><Count value={c.analyzedThisMonth} /></td>
                    <td className="text-right tabular-nums"><Count value={c.analyzedTotal} /></td>
                    <td className="text-gray-700">
                      {new Date(c.lastUsedAt).toLocaleString("ko-KR", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Seoul" })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
