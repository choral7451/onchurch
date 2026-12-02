import { Fragment } from "react";

// http(s) 주소만 링크로 만든다. 다른 형식(javascript: 등)은 글자 그대로 둔다.
const URL_RE = /https?:\/\/[^\s<>"'`]+/g;
// 문장 끝에 붙은 문장부호·닫는 괄호는 주소에서 뺀다. 괄호는 주소 안에 여는 괄호가 없을 때만 뺀다.
const TRAILING = /[.,!?;:'"’”。、…]+$/;

function splitUrl(raw: string): [url: string, rest: string] {
  let url = raw.replace(TRAILING, "");
  while (url.endsWith(")") && (url.match(/\(/g)?.length ?? 0) < (url.match(/\)/g)?.length ?? 0)) {
    url = url.slice(0, -1).replace(TRAILING, "");
  }
  return [url, raw.slice(url.length)];
}

/** 글 본문 속 http(s) 주소를 새 탭에서 여는 링크로 바꿔 보여준다. 줄바꿈 등 나머지는 그대로. */
export function LinkedText({ text }: { text: string }) {
  const parts: React.ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(URL_RE)) {
    const start = match.index ?? 0;
    const [url, rest] = splitUrl(match[0]);
    parts.push(text.slice(last, start));
    parts.push(
      <a key={start} href={url} target="_blank" rel="noopener noreferrer nofollow ugc" className="linked-text-link">
        {url}
      </a>,
    );
    parts.push(rest);
    last = start + match[0].length;
  }
  parts.push(text.slice(last));
  return <>{parts.map((p, i) => (typeof p === "string" ? <Fragment key={`t${i}`}>{p}</Fragment> : p))}</>;
}
