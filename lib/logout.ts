import { clearTokens, getRefreshToken, onchurchAuth } from "@/lib/api-client";

const PEER_WAIT_MS = 3000;

declare global {
  interface Window {
    ReactNativeWebView?: unknown;
  }
}

/**
 * 로그아웃하고 페이지를 새로 연다. 화면에 남은 내용과 뒤로 가기 캐시를 버리기 위해 router 대신 주소를 바꾼다.
 * 서버 세션도 끝내고, peer(로그인이 따로 저장되는 상대 도메인의 로그아웃 주소)를 주면 그쪽에 남은 같은 계정도 로그아웃한다.
 * 서버 응답이나 상대 도메인을 기다리지 못하면 이 도메인만 로그아웃하고 next 로 간다.
 */
export async function logout({ next, peer }: { next: string; peer?: string | null }) {
  const refreshToken = getRefreshToken();
  const ticket = refreshToken
    ? onchurchAuth.logout(refreshToken).then((r) => r?.ticket ?? null, () => null)
    : Promise.resolve(null);
  // 앱 안에서는 다른 도메인이 기기 브라우저로 열린다 — 앱에는 그 브라우저의 로그인이 없다.
  const usePeer = !!peer && !window.ReactNativeWebView;
  clearTokens();

  if (usePeer) {
    const code = await within(ticket, null);
    if (code) {
      window.location.replace(`${peer}#ticket=${code}`);
      return;
    }
  }
  window.location.replace(next);
}

function within<T>(promise: Promise<T>, fallback: T): Promise<T> {
  return Promise.race([promise, new Promise<T>((resolve) => setTimeout(() => resolve(fallback), PEER_WAIT_MS))]);
}
