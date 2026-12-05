import type { NextConfig } from "next";

// 교회가 기존에 쓰던 외부 도메인을 온교회 홈페이지로 보내는 매핑.
// 도메인을 Vercel 프로젝트(Domains)에 추가하고 DNS(A/CNAME)를 Vercel로 연결해야 동작한다.
// 예전 사이트 경로는 온교회에 없으므로 경로와 상관없이 교회 홈 첫 화면으로 보낸다.
const DOMAIN_REDIRECTS: { hosts: string[]; destination: string }[] = [
  {
    hosts: ["salpyeo.com", "www.salpyeo.com"],
    destination: "https://onchurch.everychurch.co.kr/",
  },
];

const nextConfig: NextConfig = {
  // 예배 PPT 에 로고를 넣을 때 쓴다(lib/worship-pptx.ts). 이미지 저장소(S3)가 CORS 를 허용하지 않아 /_next/image 를 거쳐 읽는다.
  images: {
    remotePatterns: [{ protocol: "https", hostname: "artinfo.s3.ap-northeast-2.amazonaws.com", pathname: "/prod/upload/**", search: "" }],
  },
  async redirects() {
    return [
      // 가입 링크 문자(서버 signup-link.ts)에 넣는 짧은 주소 — 보고 직접 쳐도 되게. 전환 분석에서 '가입 링크 문자' 경로로 잡히게 utm 을 붙인다.
      ...["everychurch.co.kr", "www.everychurch.co.kr"].map((host) => ({
        source: "/join",
        has: [{ type: "host" as const, value: host }],
        destination: "/signup?utm_source=sms&utm_medium=signup_link",
        permanent: false,
      })),
      ...DOMAIN_REDIRECTS.flatMap(({ hosts, destination }) =>
        hosts.map((host) => ({
          source: "/:path*",
          has: [{ type: "host" as const, value: host }],
          destination,
          permanent: false,
        })),
      ),
    ];
  },
};

export default nextConfig;
