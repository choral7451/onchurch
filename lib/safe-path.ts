/**
 * 로그인 뒤 돌아갈 경로. 같은 사이트의 경로("/...")만 허용하고 아니면 null.
 * "//evil.com" 과, 브라우저가 "/" 로 바꿔 읽는 역슬래시("/\evil.com")·제어문자가 든 값은 다른 사이트로 갈 수 있어 막는다.
 */
export function safePath(raw: unknown): string | null {
  if (typeof raw !== "string" || !raw.startsWith("/") || raw.startsWith("//")) return null;
  return /[\\\u0000-\u001f\u007f]/.test(raw) ? null : raw;
}
