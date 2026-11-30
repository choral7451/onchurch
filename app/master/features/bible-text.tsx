"use client";

import { useEffect, useRef, useState } from "react";
import { ApiError, onchurchMasterBible, type BibleStatus } from "@/lib/api-client";

// 예배 PPT 에 쓰는 성경 본문 등록·삭제. 사용 허락 전에는 테스트 교회에서 기관 검토용으로만 쓴다(서버에서 제한).
export function BibleTextFeature() {
  const fileRef = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<BibleStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    onchurchMasterBible
      .getStatus()
      .then((res) => { if (!cancelled) setStatus(res); })
      .catch((e) => { if (!cancelled) setError(e instanceof ApiError ? e.message : "등록 상태를 불러오지 못했습니다."); });
    return () => { cancelled = true; };
  }, []);

  async function run(work: () => Promise<BibleStatus>, fallback: string) {
    setBusy(true);
    setError("");
    try {
      setStatus(await work());
    } catch (e) {
      setError(e instanceof ApiError ? e.message : fallback);
    } finally {
      setBusy(false);
    }
  }

  const registered = !!status?.version;

  return (
    <div className="mx-auto max-w-3xl">
      <h2 className="text-xl font-bold text-gray-900">성경 본문</h2>
      <p className="mt-1 text-sm text-gray-500">개역개정 txt 파일을 한 번 등록하면, 테스트 교회의 예배 PPT에 주보의 장절에 맞는 본문이 자동으로 들어갑니다.</p>

      <section className="mt-6 rounded-xl border border-gray-200 bg-white p-5 md:p-6">
        <p className="text-sm text-gray-700" aria-live="polite">
          {busy ? "처리 중…" : !status ? (error ? "상태를 확인하지 못했습니다." : "불러오는 중…") : registered ? `${status.version} 등록됨 (${status.count.toLocaleString()}개 항목)` : "등록된 본문이 없습니다."}
        </p>
        <input
          ref={fileRef}
          type="file"
          accept=".txt,text/plain"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            if (registered && !confirm("지금 등록된 본문을 새 파일로 바꿀까요?")) return;
            void run(() => onchurchMasterBible.upload(file), "성경 본문을 등록하지 못했습니다.");
          }}
        />
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" disabled={busy || !status} onClick={() => fileRef.current?.click()} className="rounded-lg bg-gray-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-gray-700 disabled:cursor-not-allowed disabled:bg-gray-300">
            {registered ? "다른 파일로 바꾸기" : "파일 등록"}
          </button>
          {registered && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (confirm("등록된 성경 본문을 모두 삭제할까요? 예배 PPT에 본문이 더 이상 들어가지 않습니다.")) void run(onchurchMasterBible.clear, "성경 본문을 삭제하지 못했습니다.");
              }}
              className="rounded-lg border border-red-200 px-4 py-2 text-sm font-semibold text-red-700 transition hover:bg-red-50 disabled:opacity-50"
            >
              본문 삭제
            </button>
          )}
        </div>
        {error && <p className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700" role="alert">{error}</p>}
        <p className="mt-4 text-xs leading-relaxed text-gray-500">
          사용 허락 전에는 기관의 기능 확인용으로만 씁니다. 다른 교회에는 제공되지 않고, 슬라이드에 ‘기능 검토용’이 표시됩니다. 기관이 요청하거나 검토가 끝나면 삭제해 주세요.
        </p>
      </section>
    </div>
  );
}
