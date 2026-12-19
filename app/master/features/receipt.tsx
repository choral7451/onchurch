"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ApiError, onchurchMaster, type ChurchOverview } from "@/lib/api-client";

// 교회가 요청하는 이용료 영수증을 마스터가 직접 만들어 PDF로 내려받는다.
// 서버 저장 없이 화면의 미리보기를 그대로 이미지로 떠서 A4 PDF에 넣는다(한글 폰트 임베드 불필요).

const SUPPLIER = {
  name: "온교회",
  ceo: "임성준",
  bizNo: "329-35-01197",
  address: "서울특별시 방배동 1430",
  email: "artinfokorea2022@gmail.com",
};

const PAYMENT_METHODS = ["계좌이체", "카드", "현금"] as const;

function ymd(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function koDate(s: string): string {
  if (!s) return "";
  const [y, m, d] = s.split("-");
  return `${y}년 ${Number(m)}월 ${Number(d)}일`;
}

const won = (n: number) => n.toLocaleString("ko-KR");

// 금액을 한글로: 120000 → "일십이만"
function toKoreanAmount(n: number): string {
  if (!n) return "영";
  const digits = ["", "일", "이", "삼", "사", "오", "육", "칠", "팔", "구"];
  const small = ["", "십", "백", "천"];
  const big = ["", "만", "억", "조"];
  let out = "";
  let group = 0;
  while (n > 0) {
    const chunk = n % 10000;
    if (chunk) {
      let s = "";
      String(chunk)
        .padStart(4, "0")
        .split("")
        .forEach((ch, i) => {
          const v = Number(ch);
          if (v) s += digits[v] + small[3 - i];
        });
      out = s + big[group] + out;
    }
    n = Math.floor(n / 10000);
    group++;
  }
  return out;
}

function ChurchPicker({ value, onChange }: { value: ChurchOverview | null; onChange: (c: ChurchOverview | null) => void }) {
  const [keyword, setKeyword] = useState("");
  const [items, setItems] = useState<ChurchOverview[]>([]);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const seq = useRef(0);

  useEffect(() => {
    const q = keyword.trim();
    if (!q) return; // 검색어가 비면 목록 자체를 숨기므로 비울 필요 없음
    const my = ++seq.current;
    const t = setTimeout(async () => {
      setLoading(true);
      setErr("");
      try {
        const res = await onchurchMaster.listChurches({ keyword: q, publishedOnly: false, page: 1, size: 10 });
        if (my === seq.current) setItems(res.items);
      } catch (e) {
        if (my === seq.current) setErr(e instanceof ApiError ? e.message : "교회를 불러오지 못했습니다.");
      } finally {
        if (my === seq.current) setLoading(false);
      }
    }, 300);
    return () => clearTimeout(t);
  }, [keyword]);

  if (value) {
    return (
      <div className="flex items-center justify-between rounded-lg border border-gray-300 bg-gray-50 px-3 py-2.5">
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold text-gray-900">{value.name}</div>
          <div className="truncate text-xs text-gray-500">{value.address ?? "주소 없음"}</div>
        </div>
        <button type="button" onClick={() => onChange(null)} className="ml-3 shrink-0 text-xs font-medium text-gray-500 hover:text-gray-900">
          변경
        </button>
      </div>
    );
  }

  return (
    <div className="relative">
      <input
        value={keyword}
        onChange={(e) => setKeyword(e.target.value)}
        placeholder="교회 이름으로 검색"
        className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm outline-none focus:border-gray-900"
      />
      {keyword.trim() && (
        <div className="absolute inset-x-0 top-full z-10 mt-1 max-h-72 overflow-auto rounded-lg border border-gray-200 bg-white shadow-lg">
          {loading && <div className="px-3 py-2.5 text-sm text-gray-500">검색 중…</div>}
          {err && <div className="px-3 py-2.5 text-sm text-red-600">{err}</div>}
          {!loading && !err && items.length === 0 && <div className="px-3 py-2.5 text-sm text-gray-500">검색 결과가 없습니다.</div>}
          {!loading &&
            items.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  onChange(c);
                  setKeyword("");
                }}
                className="block w-full px-3 py-2.5 text-left hover:bg-gray-50"
              >
                <div className="text-sm font-medium text-gray-900">{c.name}</div>
                <div className="text-xs text-gray-500">{c.address ?? "주소 없음"}</div>
              </button>
            ))}
        </div>
      )}
    </div>
  );
}

export function ReceiptFeature() {
  const today = ymd(new Date());
  const [church, setChurch] = useState<ChurchOverview | null>(null);
  const [recipient, setRecipient] = useState("");
  const [amount, setAmount] = useState("");
  const [item, setItem] = useState("온교회 홈페이지 이용료");
  const [periodFrom, setPeriodFrom] = useState("");
  const [periodTo, setPeriodTo] = useState("");
  const [paidAt, setPaidAt] = useState(today);
  const [method, setMethod] = useState<string>("계좌이체");
  const [issuedAt, setIssuedAt] = useState(today);
  const [note, setNote] = useState("");
  const [downloading, setDownloading] = useState(false);
  const receiptRef = useRef<HTMLDivElement | null>(null);

  // 교회를 고르면 받는 이·이용 기간 기본값을 채운다(이용 기간: 결제 만료일 기준 직전 1년).
  function pickChurch(c: ChurchOverview | null) {
    setChurch(c);
    if (!c) return;
    setRecipient(c.name);
    if (c.paidUntil) {
      const to = new Date(c.paidUntil);
      const from = new Date(to);
      from.setFullYear(from.getFullYear() - 1);
      from.setDate(from.getDate() + 1);
      setPeriodFrom(ymd(from));
      setPeriodTo(ymd(to));
    } else {
      setPeriodFrom("");
      setPeriodTo("");
    }
  }

  const amountNum = Number(amount.replace(/[^0-9]/g, "")) || 0;
  const receiptNo = `OC-${issuedAt.replaceAll("-", "")}-${String(church?.id ?? 0).padStart(4, "0")}`;
  const period = periodFrom && periodTo ? `${koDate(periodFrom)} ~ ${koDate(periodTo)}` : "";
  const ready = !!church && !!recipient.trim() && amountNum > 0 && !!paidAt;

  async function download() {
    if (!receiptRef.current || !ready) return;
    setDownloading(true);
    try {
      const [{ toPng }, { jsPDF }] = await Promise.all([import("html-to-image"), import("jspdf")]);
      const node = receiptRef.current;
      const png = await toPng(node, { pixelRatio: 3, backgroundColor: "#ffffff" });
      const pdf = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait" });
      const w = 210; // A4 폭(mm), 미리보기가 A4 비율이라 여백 없이 꽉 채운다
      const h = (node.offsetHeight / node.offsetWidth) * w;
      pdf.addImage(png, "PNG", 0, 0, w, h);
      pdf.save(`영수증_${recipient.trim()}_${paidAt}.pdf`);
    } catch (e) {
      console.error(e);
      alert("PDF 생성에 실패했습니다.");
    } finally {
      setDownloading(false);
    }
  }

  const label = "mb-1.5 block text-xs font-semibold text-gray-600";
  const input = "w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm outline-none focus:border-gray-900";

  return (
    <div className="flex flex-col gap-6 xl:flex-row xl:items-start">
      {/* 입력 */}
      <div className="w-full shrink-0 space-y-4 rounded-xl border border-gray-200 bg-white p-5 xl:w-[380px]">
        <div>
          <span className={label}>교회</span>
          <ChurchPicker value={church} onChange={pickChurch} />
        </div>
        <div>
          <label className={label}>공급받는 자 (영수증에 표시될 이름)</label>
          <input value={recipient} onChange={(e) => setRecipient(e.target.value)} className={input} />
        </div>
        <div>
          <label className={label}>금액 (원)</label>
          <input
            inputMode="numeric"
            value={amountNum ? won(amountNum) : amount}
            onChange={(e) => setAmount(e.target.value.replace(/[^0-9]/g, ""))}
            placeholder="예: 120,000"
            className={input}
          />
        </div>
        <div>
          <label className={label}>품목</label>
          <input value={item} onChange={(e) => setItem(e.target.value)} className={input} />
        </div>
        <div>
          <span className={label}>이용 기간 (선택)</span>
          <div className="flex items-center gap-2">
            <input type="date" value={periodFrom} onChange={(e) => setPeriodFrom(e.target.value)} className={input} />
            <span className="text-gray-400">~</span>
            <input type="date" value={periodTo} onChange={(e) => setPeriodTo(e.target.value)} className={input} />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={label}>결제일</label>
            <input type="date" value={paidAt} onChange={(e) => setPaidAt(e.target.value)} className={input} />
          </div>
          <div>
            <label className={label}>결제 수단</label>
            <select value={method} onChange={(e) => setMethod(e.target.value)} className={input}>
              {PAYMENT_METHODS.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <label className={label}>발행일</label>
          <input type="date" value={issuedAt} onChange={(e) => setIssuedAt(e.target.value)} className={input} />
        </div>
        <div>
          <label className={label}>비고 (선택)</label>
          <input value={note} onChange={(e) => setNote(e.target.value)} className={input} />
        </div>
        <button
          type="button"
          onClick={download}
          disabled={!ready || downloading}
          className="w-full rounded-lg bg-gray-900 py-3 text-sm font-bold text-white transition hover:bg-gray-700 disabled:opacity-40"
        >
          {downloading ? "PDF 만드는 중…" : "PDF 다운로드"}
        </button>
        {!ready && <p className="text-xs text-gray-500">교회와 금액을 입력하면 내려받을 수 있습니다.</p>}
      </div>

      {/* 미리보기 — 이 영역이 그대로 PDF가 된다. 색은 hex 인라인으로 고정. */}
      <div className="min-w-0 flex-1 overflow-auto rounded-xl border border-gray-200 bg-gray-100 p-4">
        <div
          ref={receiptRef}
          style={{
            width: 794,
            minHeight: 1123,
            margin: "0 auto",
            background: "#ffffff",
            color: "#111111",
            padding: "72px 64px",
            fontFamily: "Pretendard, 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif",
            boxSizing: "border-box",
          }}
        >
          <div style={{ textAlign: "center", fontSize: 34, fontWeight: 800, letterSpacing: "0.5em", paddingLeft: "0.5em" }}>영수증</div>
          <div style={{ textAlign: "center", fontSize: 13, color: "#666666", marginTop: 8 }}>RECEIPT</div>

          <div style={{ display: "flex", justifyContent: "space-between", marginTop: 48, fontSize: 13, color: "#444444", whiteSpace: "nowrap" }}>
            <span>No. {receiptNo}</span>
            <span>발행일 {koDate(issuedAt)}</span>
          </div>

          <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 12, fontSize: 14 }}>
            <tbody>
              <Row th="공급받는 자" td={`${recipient || "—"} 귀하`} bold />
              {church?.address && <Row th="주소" td={church.address} />}
            </tbody>
          </table>

          <div
            style={{
              marginTop: 32,
              border: "2px solid #111111",
              padding: "22px 24px",
              display: "flex",
              alignItems: "baseline",
              justifyContent: "space-between",
            }}
          >
            {/* PDF는 SVG로 다시 그려서 글자 폭이 화면과 미세하게 달라진다 → 줄바꿈 금지 */}
            <span style={{ fontSize: 15, fontWeight: 700, whiteSpace: "nowrap" }}>합계 금액</span>
            <span style={{ display: "flex", alignItems: "baseline", gap: 14, fontSize: 15, whiteSpace: "nowrap" }}>
              <span style={{ color: "#555555" }}>금 {toKoreanAmount(amountNum)}원정</span>
              <span style={{ fontSize: 24, fontWeight: 800 }}>₩{won(amountNum)}</span>
            </span>
          </div>

          <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 32, fontSize: 14 }}>
            <thead>
              <tr>
                <Th>품목</Th>
                <Th>이용 기간</Th>
                <Th align="right">금액</Th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <Td>{item}</Td>
                <Td nowrap>{period || "—"}</Td>
                <Td align="right" nowrap>{won(amountNum)}원</Td>
              </tr>
            </tbody>
          </table>

          <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 24, fontSize: 14 }}>
            <tbody>
              <Row th="결제일" td={koDate(paidAt)} />
              <Row th="결제 수단" td={method} />
              {note.trim() && <Row th="비고" td={note} />}
            </tbody>
          </table>

          <div style={{ textAlign: "center", fontSize: 16, marginTop: 56 }}>위 금액을 정히 영수합니다.</div>
          <div style={{ textAlign: "center", fontSize: 15, marginTop: 12, color: "#444444" }}>{koDate(issuedAt)}</div>

          <div style={{ marginTop: 56, fontSize: 14 }}>
            <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 10 }}>공급자</div>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <tbody>
                <Row th="상호" td={SUPPLIER.name} />
                <Row th="대표자" td={SUPPLIER.ceo} />
                <Row th="사업자등록번호" td={SUPPLIER.bizNo} />
                <Row th="주소" td={SUPPLIER.address} />
                <Row th="이메일" td={SUPPLIER.email} />
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}

const cellBorder = "1px solid #d4d4d4";

function Row({ th, td, bold }: { th: string; td: string; bold?: boolean }) {
  return (
    <tr>
      <th style={{ width: 150, textAlign: "left", fontWeight: 600, background: "#f5f5f5", border: cellBorder, padding: "10px 14px", color: "#333333" }}>{th}</th>
      <td style={{ border: cellBorder, padding: "10px 14px", fontWeight: bold ? 700 : 400 }}>{td}</td>
    </tr>
  );
}

function Th({ children, align = "left" }: { children: ReactNode; align?: "left" | "right" }) {
  return (
    <th style={{ textAlign: align, fontWeight: 600, background: "#f5f5f5", border: cellBorder, padding: "10px 14px", color: "#333333" }}>{children}</th>
  );
}

function Td({ children, align = "left", nowrap }: { children: ReactNode; align?: "left" | "right"; nowrap?: boolean }) {
  return <td style={{ textAlign: align, border: cellBorder, padding: "10px 14px", whiteSpace: nowrap ? "nowrap" : undefined }}>{children}</td>;
}
