// 교회 로고·배너(S3)를 교회 주소 아래에서 내보낸다. S3 호스트는 robots.txt 가 403 이라 네이버가
// favicon·og:image 를 '수집 제한'으로 처리한다. 같은 이미지를 교회 도메인으로 주면 수집된다.
// 우리 업로드 폴더(prod/upload/)만 내보내 다른 파일을 대신 받아 주는 통로가 되지 않게 한다.
const S3_ORIGIN = "https://artinfo.s3.ap-northeast-2.amazonaws.com";
const ALLOWED_PREFIX = "prod/upload/";

export async function GET(_req: Request, { params }: { params: Promise<{ key: string[] }> }) {
  const key = (await params).key.map(encodeURIComponent).join("/");
  if (!key.startsWith(ALLOWED_PREFIX) || key.includes("..")) return new Response("Not Found", { status: 404 });

  const res = await fetch(`${S3_ORIGIN}/${key}`, { next: { revalidate: 86400 } }).catch(() => null);
  const type = res?.headers.get("content-type") ?? "";
  if (!res?.ok || !type.startsWith("image/")) return new Response("Not Found", { status: 404 });

  return new Response(res.body, {
    headers: {
      "Content-Type": type,
      // 업로드 파일은 주소마다 내용이 바뀌지 않는다
      "Cache-Control": "public, max-age=86400, s-maxage=604800, immutable",
    },
  });
}
