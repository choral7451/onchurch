// 성도 입력 칸의 선택지·형식 검사. 성도 등록 화면과 엑셀 올리기가 함께 쓴다.

export const POSITIONS = ["목사", "부목사", "강도사", "전도사", "장로", "권사", "안수집사", "집사", "성도"];
export const FAITH_LEVELS = ["등록", "학습", "세례", "입교", "유아세례", "어린이세례"];

// 한국 전화번호 형식으로 자동 정리(숫자만 추출 후 하이픈 삽입).
export function formatPhone(v: string): string {
  const d = v.replace(/[^0-9]/g, "").slice(0, 11);
  if (d.startsWith("02")) {
    if (d.length <= 2) return d;
    if (d.length <= 5) return `${d.slice(0, 2)}-${d.slice(2)}`;
    if (d.length <= 9) return `${d.slice(0, 2)}-${d.slice(2, 5)}-${d.slice(5)}`;
    return `${d.slice(0, 2)}-${d.slice(2, 6)}-${d.slice(6, 10)}`;
  }
  if (d.length <= 3) return d;
  if (d.length <= 7) return `${d.slice(0, 3)}-${d.slice(3)}`;
  return `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7, 11)}`;
}

export function isValidPhone(v: string): boolean {
  if (!v.trim()) return true; // 선택 항목
  return /^0\d{1,2}-?\d{3,4}-?\d{4}$/.test(v.trim());
}

export function isValidEmail(v: string): boolean {
  if (!v.trim()) return true; // 선택 항목
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());
}

export function isValidDate(v: string): boolean {
  if (!v.trim()) return true; // 선택 항목
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v.trim());
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return false;
  const dt = new Date(year, month - 1, day);
  return dt.getFullYear() === year && dt.getMonth() === month - 1 && dt.getDate() === day;
}
