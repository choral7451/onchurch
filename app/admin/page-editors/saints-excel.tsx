"use client";

import { useRef, useState } from "react";
import type { Cell, DataValidation, Workbook } from "exceljs";
import {
  ApiError,
  onchurchChurchSaint,
  type ChurchSaint,
  type ChurchSaintWriteInput,
  type SaintGender,
  type SaintTag,
} from "@/lib/api-client";
import { FAITH_LEVELS, POSITIONS, formatPhone, isValidDate, isValidEmail, isValidPhone } from "./saints-fields";

type ColumnKey = "name" | "gender" | "birthDate" | "phone" | "email" | "position" | "ordinationDate" | "faithLevel" | "address" | "tags";

// 양식의 열. aliases 는 교회가 쓰던 명부를 그대로 올려도 읽히도록 받아 주는 다른 이름.
const COLUMNS: { key: ColumnKey; header: string; width: number; aliases: string[]; guide: string; example: string }[] = [
  { key: "name", header: "이름(필수)", width: 14, aliases: ["이름", "성명"], guide: "꼭 적어 주세요.", example: "홍길동" },
  { key: "gender", header: "성별", width: 8, aliases: ["성별"], guide: "남 또는 여", example: "남" },
  { key: "birthDate", header: "생년월일", width: 14, aliases: ["생년월일", "생일"], guide: "연-월-일 순서로", example: "1980-03-15" },
  { key: "phone", header: "연락처", width: 16, aliases: ["연락처", "전화번호", "휴대폰", "핸드폰"], guide: "휴대폰이나 집 전화", example: "010-1234-5678" },
  { key: "email", header: "이메일", width: 24, aliases: ["이메일", "email"], guide: "", example: "name@example.com" },
  { key: "position", header: "직분", width: 12, aliases: ["직분"], guide: POSITIONS.join(" · ") + " 중 하나", example: "집사" },
  { key: "ordinationDate", header: "임직일", width: 14, aliases: ["임직일"], guide: "연-월-일 순서로", example: "2015-03-20" },
  { key: "faithLevel", header: "신급", width: 12, aliases: ["신급"], guide: FAITH_LEVELS.join(" · ") + " 중 하나", example: "세례" },
  { key: "address", header: "주소", width: 36, aliases: ["주소"], guide: "", example: "서울특별시 강남구 ..." },
  { key: "tags", header: "태그", width: 24, aliases: ["태그"], guide: "여러 개는 쉼표로 구분. 없는 태그는 새로 만들어집니다.", example: "찬양대, 1구역" },
];

const MAX_ROWS = 2000;
const SAMPLE_NOTE = "← 예시입니다. 이 줄은 지우지 마세요. (등록되지 않습니다) 아래 줄부터 적어 주세요.";
const exampleOf = (key: ColumnKey) => COLUMNS.find((c) => c.key === key)?.example ?? "";

const GENDER_BY_TEXT: Record<string, SaintGender> = {
  남: "male", 남자: "male", 남성: "male", m: "male", male: "male",
  여: "female", 여자: "female", 여성: "female", f: "female", female: "female",
};

type ParsedRow = { input: Omit<ChurchSaintWriteInput, "tagIds">; tagNames: string[] };
type Parsed = {
  fileName: string;
  rows: ParsedRow[];
  duplicates: number;
  errors: { row: number; message: string }[];
};

async function newWorkbook(): Promise<Workbook> {
  // 엑셀 라이브러리는 무거워서 버튼을 누를 때만 불러온다.
  const mod = await import("exceljs");
  const ExcelJS = (mod as unknown as { default?: typeof mod }).default ?? mod;
  return new ExcelJS.Workbook();
}

async function downloadTemplate() {
  const wb = await newWorkbook();
  // 제목 줄과 예시 줄은 스크롤해도 위에 고정된다.
  const ws = wb.addWorksheet("성도 명부", { views: [{ state: "frozen", ySplit: 2 }] });
  // 모든 열을 '텍스트' 서식으로 두어 010 의 앞자리 0 이나 날짜가 엑셀에서 바뀌지 않게 한다.
  ws.columns = COLUMNS.map((c) => ({ header: c.header, key: c.key, width: c.width, style: { numFmt: "@", protection: { locked: false } } }));
  // 쓰던 명부를 넓게 붙여 넣어도 막히지 않게 옆 열도 풀어 둔다.
  for (let col = COLUMNS.length + 1; col <= 26; col++) ws.getColumn(col).protection = { locked: false };

  const head = ws.getRow(1);
  const sample = ws.addRow(COLUMNS.map((c) => c.example));
  ws.getColumn(COLUMNS.length + 1).width = 52;
  sample.getCell(COLUMNS.length + 1).value = SAMPLE_NOTE;
  COLUMNS.forEach((c, i) => {
    const h = head.getCell(i + 1);
    h.font = { bold: true };
    h.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE8EEF7" } };
    h.protection = { locked: true };
    if (c.guide) h.note = c.guide;
  });
  for (let col = 1; col <= COLUMNS.length + 1; col++) {
    const cell = sample.getCell(col);
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFF2A8" } };
    cell.protection = { locked: true };
  }
  sample.getCell(COLUMNS.length + 1).font = { bold: true, color: { argb: "FFB45309" } };

  const lists: Partial<Record<ColumnKey, string[]>> = { gender: ["남", "여"], position: POSITIONS, faithLevel: FAITH_LEVELS };
  COLUMNS.forEach((c, i) => {
    const options = lists[c.key];
    if (!options) return;
    // 칸마다 넣으면 라이브러리가 범위를 겹쳐 기록하므로, 열 범위 하나로 넣는다.
    const letter = ws.getColumn(i + 1).letter;
    (ws as unknown as { dataValidations: { add: (range: string, v: DataValidation) => void } }).dataValidations.add(`${letter}3:${letter}1002`, {
      type: "list",
      allowBlank: true,
      formulae: [`"${options.join(",")}"`],
    });
  });
  // 시트 보호: 제목 줄과 예시 줄만 잠가 지우거나 고칠 수 없게 한다(비밀번호 없음).
  await ws.protect("", { selectLockedCells: true, selectUnlockedCells: true, formatCells: true, formatColumns: true, formatRows: true });

  const buf = await wb.xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "성도명부_양식.xlsx";
  a.click();
  URL.revokeObjectURL(url);
}

function cellText(cell: Cell): string {
  const v = cell.value;
  if (v == null) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(cell.text ?? "").trim();
}

// 1980-03-15 · 1980.3.15 · 19800315 · 엑셀 날짜 숫자를 YYYY-MM-DD 로 맞춘다. 읽을 수 없으면 undefined.
function normalizeDate(raw: string): string | null | undefined {
  if (!raw) return null;
  const [a, b, c] = raw.match(/\d+/g) ?? [];
  let s: string;
  if (a && b && c && a.length === 4) {
    s = `${a}-${b.padStart(2, "0")}-${c.padStart(2, "0")}`;
  } else if (a && !b && a.length === 8) {
    s = `${a.slice(0, 4)}-${a.slice(4, 6)}-${a.slice(6)}`;
  } else if (/^\d{1,5}$/.test(raw)) {
    s = new Date(Math.round((Number(raw) - 25569) * 86400000)).toISOString().slice(0, 10);
  } else {
    return undefined;
  }
  return isValidDate(s) ? s : undefined;
}

function normalizePhone(raw: string): string | null | undefined {
  if (!raw) return null;
  let d = raw.replace(/[^0-9]/g, "");
  // 숫자 서식 칸에 적어 앞자리 0 이 떨어진 번호를 되살린다.
  if (!d.startsWith("0") && (d.length === 9 || d.length === 10)) d = `0${d}`;
  const phone = formatPhone(d);
  return isValidPhone(phone) ? phone : undefined;
}

const dupKey = (name: string, phone: string | null) => `${name}|${(phone ?? "").replace(/[^0-9]/g, "")}`;

async function parseFile(file: File, saints: ChurchSaint[]): Promise<Parsed> {
  const wb = await newWorkbook();
  await wb.xlsx.load(await file.arrayBuffer());
  const ws = wb.worksheets[0];
  if (!ws) throw new Error("파일에 시트가 없습니다.");

  const colOf = new Map<ColumnKey, number>();
  ws.getRow(1).eachCell((cell, col) => {
    const h = cellText(cell).replace(/\(.*?\)|\*|\s/g, "").toLowerCase();
    const found = COLUMNS.find((c) => c.aliases.includes(h));
    if (found && !colOf.has(found.key)) colOf.set(found.key, col);
  });
  if (!colOf.has("name")) throw new Error("첫 줄에서 ‘이름’ 칸을 찾지 못했습니다. 양식을 내려받아 그대로 써 주세요.");

  const seen = new Set(saints.map((s) => dupKey(s.name, s.phone)));
  const result: Parsed = { fileName: file.name, rows: [], duplicates: 0, errors: [] };

  ws.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    const get = (key: ColumnKey) => {
      const col = colOf.get(key);
      return col ? cellText(row.getCell(col)) : "";
    };
    if (COLUMNS.every((c) => !get(c.key))) return;
    // 양식의 노란 예시 줄은 등록하지 않는다.
    if (get("name") === exampleOf("name") && get("phone") === exampleOf("phone")) return;

    const problems: string[] = [];
    const name = get("name");
    if (!name) problems.push("이름이 없습니다");
    else if (name.length > 80) problems.push("이름이 너무 깁니다");

    const genderText = get("gender").toLowerCase();
    const gender = genderText ? GENDER_BY_TEXT[genderText] : null;
    if (gender === undefined) problems.push("성별은 남 또는 여로 적어 주세요");

    const birthDate = normalizeDate(get("birthDate"));
    if (birthDate === undefined) problems.push("생년월일을 읽을 수 없습니다 (예: 1980-03-15)");
    const ordinationDate = normalizeDate(get("ordinationDate"));
    if (ordinationDate === undefined) problems.push("임직일을 읽을 수 없습니다 (예: 2015-03-20)");

    const phone = normalizePhone(get("phone"));
    if (phone === undefined) problems.push("연락처 형식이 올바르지 않습니다 (예: 010-1234-5678)");

    const email = get("email") || null;
    if (email && (!isValidEmail(email) || email.length > 200)) problems.push("이메일 형식이 올바르지 않습니다");

    const position = get("position") || null;
    if (position && !POSITIONS.includes(position)) problems.push(`직분은 ${POSITIONS.join("·")} 중 하나로 적어 주세요`);
    const faithLevel = get("faithLevel") || null;
    if (faithLevel && !FAITH_LEVELS.includes(faithLevel)) problems.push(`신급은 ${FAITH_LEVELS.join("·")} 중 하나로 적어 주세요`);

    const address = get("address") || null;
    if (address && address.length > 500) problems.push("주소가 너무 깁니다");

    const tagNames = Array.from(new Set(get("tags").split(/[,，;、]/).map((t) => t.trim()).filter(Boolean)));
    if (tagNames.some((t) => t.length > 40)) problems.push("태그 이름은 40자까지입니다");

    if (problems.length > 0) {
      result.errors.push({ row: rowNumber, message: problems.join(", ") });
      return;
    }
    const key = dupKey(name, phone ?? null);
    if (seen.has(key)) {
      result.duplicates += 1;
      return;
    }
    seen.add(key);
    result.rows.push({
      input: {
        name,
        photoUrl: null,
        birthDate: birthDate ?? null,
        gender: gender ?? null,
        phone: phone ?? null,
        email,
        address,
        position,
        ordinationDate: ordinationDate ?? null,
        faithLevel,
      },
      tagNames,
    });
  });
  return result;
}

/** 성도 명부를 엑셀로 한 번에 등록하는 패널: 양식 내려받기 → 파일 선택 → 확인 → 등록. */
export function SaintsExcelImport({
  saints,
  tags,
  onDone,
}: {
  saints: ChurchSaint[];
  tags: SaintTag[];
  onDone: () => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<"" | "template" | "reading" | "saving">("");
  const [parsed, setParsed] = useState<Parsed | null>(null);
  const [errMsg, setErrMsg] = useState("");
  const [doneMsg, setDoneMsg] = useState("");

  async function onTemplate() {
    setBusy("template");
    setErrMsg("");
    try {
      await downloadTemplate();
    } catch {
      setErrMsg("양식을 만들지 못했습니다. 잠시 후 다시 시도해 주세요.");
    } finally {
      setBusy("");
    }
  }

  async function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setErrMsg("");
    setDoneMsg("");
    setParsed(null);
    if (!/\.xlsx$/i.test(file.name)) {
      setErrMsg("엑셀 파일(.xlsx)만 올릴 수 있습니다. 옛 형식(.xls)은 엑셀에서 ‘다른 이름으로 저장 → Excel 통합 문서(.xlsx)’로 바꿔 주세요.");
      return;
    }
    setBusy("reading");
    try {
      const result = await parseFile(file, saints);
      if (result.rows.length > MAX_ROWS) {
        setErrMsg(`한 번에 ${MAX_ROWS.toLocaleString()}명까지 올릴 수 있습니다. 파일을 나누어 올려 주세요.`);
      } else if (result.rows.length === 0 && result.duplicates === 0 && result.errors.length === 0) {
        setErrMsg("파일에 적힌 성도가 없습니다. 노란 예시 줄 아래부터 한 줄에 한 명씩 적어 주세요.");
      } else {
        setParsed(result);
      }
    } catch (err) {
      setErrMsg(err instanceof Error && err.message.includes("‘이름’") ? err.message : "파일을 읽지 못했습니다. 엑셀 파일(.xlsx)이 맞는지 확인해 주세요.");
    } finally {
      setBusy("");
    }
  }

  const newTagNames = parsed
    ? Array.from(new Set(parsed.rows.flatMap((r) => r.tagNames))).filter((n) => !tags.some((t) => t.name === n))
    : [];

  async function register() {
    if (!parsed || parsed.rows.length === 0) return;
    setBusy("saving");
    setErrMsg("");
    try {
      const idByName = new Map(tags.map((t) => [t.name, t.id]));
      for (const name of newTagNames) {
        const created = await onchurchChurchSaint.createTag(name);
        idByName.set(created.name, created.id);
      }
      const { createdCount } = await onchurchChurchSaint.bulkCreate(
        parsed.rows.map((r) => ({
          ...r.input,
          tagIds: r.tagNames.map((n) => idByName.get(n)).filter((id): id is number => id != null),
        })),
      );
      setParsed(null);
      setDoneMsg(`${createdCount.toLocaleString()}명을 등록했습니다.`);
      onDone();
    } catch (err) {
      setErrMsg(err instanceof ApiError ? err.message : "등록에 실패했습니다. 한 명도 등록되지 않았으니 다시 시도해 주세요.");
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="sm-panel">
      <h4>엑셀로 한 번에 등록</h4>
      <p>양식을 내려받아 노란 예시 줄 아래부터 성도 정보를 채운 뒤 올려 주세요. 이름만 꼭 적고 나머지는 비워 두어도 됩니다.</p>
      {errMsg && <div className="phone-msg phone-msg-error" style={{ marginBottom: 10 }}>{errMsg}</div>}
      {doneMsg && <div className="phone-msg phone-msg-success" style={{ marginBottom: 10 }}>{doneMsg}</div>}

      <input ref={fileRef} type="file" accept=".xlsx" onChange={onPick} hidden />
      <div className="sm-row-inline">
        <button type="button" className="btn btn-secondary" onClick={onTemplate} disabled={busy !== ""}>
          {busy === "template" ? "양식 만드는 중..." : "① 양식 내려받기"}
        </button>
        <button type="button" className="btn btn-secondary" onClick={() => fileRef.current?.click()} disabled={busy !== ""}>
          {busy === "reading" ? "파일 읽는 중..." : "② 작성한 엑셀 올리기"}
        </button>
      </div>

      {parsed && (
        <div style={{ marginTop: 16 }}>
          <p style={{ color: "var(--ink)" }}>
            <b>{parsed.fileName}</b> — 등록할 성도 <b>{parsed.rows.length.toLocaleString()}</b>명
            {parsed.duplicates > 0 && <>, 이미 명부에 있어 건너뛰는 성도 {parsed.duplicates.toLocaleString()}명</>}
            {parsed.errors.length > 0 && <>, 고쳐야 할 줄 {parsed.errors.length.toLocaleString()}개</>}
            {newTagNames.length > 0 && <>. 새 태그 {newTagNames.length}개({newTagNames.join(", ")})가 만들어집니다</>}
          </p>
          {parsed.errors.length > 0 && (
            <div className="phone-msg phone-msg-error" style={{ marginBottom: 12 }}>
              아래 줄은 등록되지 않습니다. 엑셀에서 고친 뒤 다시 올리면 이미 등록된 성도는 건너뛰고 나머지만 등록됩니다.
              <ul style={{ margin: "8px 0 0", paddingLeft: 18, lineHeight: 1.7 }}>
                {parsed.errors.slice(0, 20).map((e) => (
                  <li key={e.row}>{e.row}번째 줄: {e.message}</li>
                ))}
                {parsed.errors.length > 20 && <li>외 {parsed.errors.length - 20}줄</li>}
              </ul>
            </div>
          )}
          <div className="sm-row-inline">
            <button type="button" className="btn btn-primary" onClick={register} disabled={busy !== "" || parsed.rows.length === 0}>
              {busy === "saving" ? "등록 중..." : `${parsed.rows.length.toLocaleString()}명 등록하기`}
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setParsed(null)} disabled={busy !== ""}>
              취소
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
