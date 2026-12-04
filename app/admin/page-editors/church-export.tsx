"use client";

import { useState } from "react";
import { ApiError, onchurchExport } from "@/lib/api-client";

const INCLUDED = [
  "교회 정보 · 담임목사 · 교역자 · 연혁 · 비전",
  "예배 시간 · 예배 순서 · 배너 · 오시는 길",
  "설교 · 공지 · 주보 · 일정 · 갤러리 · 추가 페이지",
  "커뮤니티 글과 댓글 · 홈페이지 회원 목록",
  "성도 명부 · 가족 관계 · 기도 제목 · 태그 · 출석 · 심방 기록",
  "위 자료에 올린 사진·파일 원본 전부",
];

/** 교회 자료 전체를 ZIP 하나로 내려받는다. 표는 엑셀에서 바로 열리는 CSV, 사진·파일은 원본 그대로. */
export function ChurchExportPanel() {
  const [state, setState] = useState<"idle" | "preparing" | "started">("idle");
  const [error, setError] = useState<string | null>(null);

  async function download() {
    setError(null);
    setState("preparing");
    try {
      const url = await onchurchExport.downloadUrl();
      // 링크로 바로 받게 해 큰 파일도 브라우저 메모리에 담지 않는다.
      window.location.href = url;
      setState("started");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "내려받기를 시작하지 못했습니다. 잠시 후 다시 시도해주세요.");
      setState("idle");
    }
  }

  return (
    <section className="admin-section">
      <div className="admin-section-head">
        <div className="admin-section-eyebrow">DATA</div>
        <h2>우리 교회 자료 내려받기</h2>
        <p>온교회에 등록한 우리 교회의 모든 내용과 사진·파일을 ZIP 파일 하나로 내려받습니다. 언제든 보관용으로 받아 두실 수 있습니다.</p>
      </div>
      <div className="admin-section-body">
        <ul style={{ margin: "0 0 16px", paddingLeft: 18, lineHeight: 1.8, color: "var(--ink-2, #475569)", fontSize: 14 }}>
          {INCLUDED.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
        <p style={{ margin: "0 0 16px", fontSize: 13, color: "var(--ink-3, #64748b)", lineHeight: 1.6 }}>
          내용은 엑셀에서 바로 열리는 표(CSV)로, 사진·파일은 항목별 폴더에 원본 그대로 담깁니다. 사진이 많으면 받는 데 몇 분 걸릴 수 있습니다.
          <br />
          성도 개인정보가 들어 있어 <b>교회 대표 계정</b>으로만 받을 수 있습니다. 받은 파일은 안전한 곳에 보관해 주세요.
        </p>
        <button type="button" className="btn btn-primary" onClick={download} disabled={state === "preparing"}>
          {state === "preparing" ? "준비 중…" : "전체 자료 내려받기 (ZIP)"}
        </button>
        {state === "started" && (
          <p style={{ marginTop: 12, fontSize: 13, color: "var(--ink-2, #475569)" }}>
            내려받기를 시작했습니다. 브라우저 아래쪽이나 다운로드 폴더를 확인해 주세요.
          </p>
        )}
        {error && <p className="admin-field-error" style={{ marginTop: 12 }}>{error}</p>}
      </div>
    </section>
  );
}
