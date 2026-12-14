import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { LandingNav } from "@/components/marketing/landing-nav";
import { LandingFooter } from "@/components/marketing/landing-footer";
import { HideWhenAuthed } from "@/components/marketing/hide-when-authed";
import { ShowWhenAuthed } from "@/components/marketing/show-when-authed";
import { buildAdminUrl } from "@/lib/site-host";
import { ContactSticky } from "@/components/marketing/contact-sticky";
import { SectionTracker } from "@/components/marketing/section-tracker";
import { LandingTracker } from "@/components/marketing/landing-tracker";
import { Coin3D, Cross3D, Orb, OrbRibbon } from "@/components/marketing/landing-3d";
import bannerImage from "@/public/landing/banner.jpg";
import bannerAllInOne from "@/public/landing/banner-all-in-one.jpg";
import bannerLaunch from "@/public/landing/banner-launch.jpg";
import bannerTrial from "@/public/landing/banner-trial.jpg";
import bannerMobile from "@/public/landing/banner-mobile.jpg";
import { LandingBannerGallery } from "@/components/marketing/landing-banner-gallery";
import { fetchPublicChurchList } from "@/lib/public-site";
import { fetchPublicBanners } from "@/lib/seo";

export const metadata: Metadata = {
  title: { absolute: "교회 홈페이지·성도 관리·교회 앱, 월 1만원 | 온교회" },
  description: "교회 홈페이지, 성도 관리, 우리 교회 앱까지 월 1만원 하나로. 코딩 없이 5분이면 개설, 7일 무료 체험.",
  keywords: [
    "교회 홈페이지",
    "교회 홈페이지 만들기",
    "교회 홈페이지 제작",
    "교회 홈페이지 빌더",
    "교회 홈페이지 템플릿",
    "교회 홈페이지 무료 체험",
    "작은 교회 홈페이지",
    "교회 사이트",
    "교회 웹사이트",
    "예배 홈페이지",
    "설교 영상 홈페이지",
    "주보 업로드",
    "교회 공지",
    "교회 갤러리",
    "성경 통독 홈페이지",
    "교회 서브도메인",
    "교회 앱",
    "교회 어플",
    "성도 관리 프로그램",
    "교회 출석 관리",
    "온교회",
  ],
  alternates: { canonical: "https://everychurch.co.kr/" },
  openGraph: {
    type: "website",
    locale: "ko_KR",
    url: "https://everychurch.co.kr/",
    siteName: "온교회",
    title: "교회 홈페이지·성도 관리·교회 앱, 월 1만원 | 온교회",
    description: "교회 홈페이지, 성도 관리, 우리 교회 앱까지 월 1만원 하나로. 코딩 없이 5분이면 개설, 7일 무료 체험.",
  },
  twitter: {
    card: "summary_large_image",
    title: "교회 홈페이지·성도 관리·교회 앱, 월 1만원 | 온교회",
    description: "교회 홈페이지, 성도 관리, 우리 교회 앱까지 월 1만원 하나로. 코딩 없이 5분이면 개설, 7일 무료 체험.",
  },
};

const JSON_LD = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": "https://everychurch.co.kr/#organization",
      name: "온교회",
      alternateName: "Everychurch",
      url: "https://everychurch.co.kr/",
      description: "교회를 위해 처음부터 설계된 홈페이지 빌더 서비스.",
      sameAs: ["https://everychurch.co.kr/"],
    },
    {
      "@type": "WebSite",
      "@id": "https://everychurch.co.kr/#website",
      url: "https://everychurch.co.kr/",
      name: "온교회 — 교회 홈페이지 빌더",
      inLanguage: "ko-KR",
      publisher: { "@id": "https://everychurch.co.kr/#organization" },
    },
    {
      "@type": "SoftwareApplication",
      name: "온교회 — 교회 홈페이지 제작 빌더",
      operatingSystem: "Web, iOS, Android",
      applicationCategory: "BusinessApplication",
      description:
        "교회 홈페이지, 성도·출석 관리, 아이폰·안드로이드 교회 앱을 월 1만원에 함께 제공. 코딩 없이 5분이면 개설.",
      offers: {
        "@type": "Offer",
        price: "10000",
        priceCurrency: "KRW",
        priceSpecification: {
          "@type": "UnitPriceSpecification",
          price: "10000",
          priceCurrency: "KRW",
          unitText: "MONTH",
        },
      },
    },
  ],
};

/** 월 1만원에 함께 들어 있는 세 가지 — 랜딩의 중심 메시지 */
const TRIO: { id: "site" | "members" | "app"; name: string; lead: string; items: string[] }[] = [
  {
    id: "site",
    name: "교회 홈페이지",
    lead: "새가족이 검색해서 처음 만나는 우리 교회.",
    items: [
      "소개·예배·말씀·공지·일정·갤러리·부서·통독 8종 페이지",
      "필요한 페이지만 토글로 켜고 끄기",
      "네이버·구글 검색 최적화, 휴대폰 화면 자동 대응",
      "우리교회.everychurch.co.kr 주소와 보안 인증서 기본",
    ],
  },
  {
    id: "members",
    name: "성도 관리",
    lead: "엑셀과 수첩에 흩어진 명부를 한 곳에.",
    items: [
      "성도 명부와 직분·신급·가족관계",
      "심방 기록을 성도별로 쌓기",
      "예배별 출석 체크와 성도별 출석 현황",
      "휴대폰에서도 바로 열리는 관리자 화면",
    ],
  },
  {
    id: "app",
    name: "교회 앱",
    lead: "성도 휴대폰 홈 화면에 우리 교회가.",
    items: [
      "아이폰·안드로이드 앱, 교회를 검색해 바로 가입",
      "공지·설교·앨범을 올리면 성도에게 알림",
      "성도끼리 글과 댓글을 나누는 교제 게시판",
      "앱을 따로 만들 필요 없이 홈페이지 내용 그대로",
    ],
  },
];

const PROBLEMS: { title: string; desc: string; solve: string }[] = [
  { title: "홈페이지, 명부, 앱이 다 따로", desc: "홈페이지는 외주로 수백만 원, 성도 명부는 엑셀, 앱은 엄두도 못 냅니다. 프로그램마다 비용과 관리가 따로 붙죠.", solve: "홈페이지·성도 관리·교회 앱을 월 1만원 하나로. 제작비도 추가 결제도 없습니다." },
  { title: "만들 줄 아는 사람이 없어요", desc: "코딩·디자인을 아는 사람이 없어 결국 외주. 담당 간사·청년이 바뀌면 아무도 손대지 못하고 방치됩니다.", solve: "코딩 없이 입력과 토글만으로 완성. 담당자가 바뀌어도 누구나 이어받을 수 있습니다." },
  { title: "진짜 문제는 '만든 다음'", desc: "주보·공지·설교 영상은 매주 올려야 하는데, 업데이트가 번거로워 결국 몇 달째 멈춘 홈페이지가 됩니다.", solve: "주보·공지·설교 영상을 관리자 콘솔에서 클릭 몇 번으로 올립니다. 매주 5분이면 충분해요." },
  { title: "검색해도 안 나오고, 폰에선 깨져요", desc: "네이버·구글에 검색되지 않고, 오래된 홈페이지는 모바일에서 레이아웃이 깨집니다. 정작 성도·새가족은 폰으로 보는데 말이죠.", solve: "네이버·구글 검색 최적화(SEO)와 모바일 대응이 기본으로 적용됩니다." },
];

/** 실제 가입 화면(app/signup/form.tsx) 순서와 맞춘다 */
const STEPS: { title: string; desc: string }[] = [
  { title: "교회 정보 입력", desc: "교회 이름과 홈페이지 주소, 연락처를 적어요." },
  { title: "휴대폰 인증", desc: "문자로 받은 6자리 번호를 입력해요." },
  { title: "홈페이지 오픈", desc: "가입을 마치면 바로 공개돼요." },
];

const FAQ: { q: string; a: string }[] = [
  { q: "홈페이지에는 어떤 페이지가 있나요?", a: "교회 소개, 예배 안내, 말씀, 공지, 일정, 갤러리, 부서, 통독 — 총 8종의 페이지를 제공합니다. 모든 페이지는 관리자 콘솔에서 토글로 켜고 끌 수 있어 우리 교회에 필요한 것만 운영할 수 있습니다." },
  { q: "도메인은 어떻게 발급되나요?", a: "가입 즉시 yourchurch.everychurch.co.kr 형태의 서브도메인이 발급되며 SSL이 자동 적용됩니다. 발급된 슬러그는 관리자 콘솔에서 언제든 변경할 수 있습니다." },
  { q: "사이트는 언제부터 공개되나요?", a: "기본 정보(이름·연락처·주소)를 입력한 뒤 관리자 콘솔 상단의 \"사이트 운영\" 토글을 ON 하시면 즉시 공개됩니다. 작성 중에는 OFF로 두고 충분히 준비한 뒤 공개하셔도 됩니다." },
  { q: "월 1만원에 정말 다 들어 있나요?", a: "네. 교회 규모와 무관하게 월 1만원이면 홈페이지, 성도·출석 관리, 교회 앱까지 모두 쓰실 수 있습니다. 기능별 추가 요금은 없습니다. 사이트 운영을 시작하면 7일 무료 체험이 자동으로 시작되어 자유롭게 둘러보실 수 있습니다." },
  { q: "교회 앱은 따로 만들어야 하나요?", a: "아니요. 성도는 앱스토어나 구글 플레이에서 '온교회' 앱을 설치한 뒤 우리 교회를 검색해 가입하면 됩니다. 홈페이지에 올린 공지·설교·앨범이 앱에 그대로 보이고, 새 글이 올라오면 알림이 갑니다. 관리자 화면에 있는 앱 설치 QR을 주보에 넣어 안내해 보세요." },
];

/** 테스트 계정이 운영하는 교회(ownerIsTest) — 랜딩의 교회 목록·교회 수에서 뺀다. 목록 API에는 이 값이 없어 주소로 거른다. */
const TEST_CHURCH_SLUGS = ["onchurch", "yeheungchurch"];
// 랜딩에서 눌러서 둘러보는 예시 교회. 이 순서대로 보여주고, 비공개 등으로 빠지면 목록 앞쪽 교회로 채운다.
const EXAMPLE_CHURCH_SLUGS = ["cheonseong", "nonhyeon", "epfgtv", "eumch"];

function churchUrl(slug: string): string {
  // ?from=landing → 데모로 넘어온 방문자에게만 교회 사이트에서 무료체험 스티키를 띄우기 위한 표시.
  return `https://${slug}.everychurch.co.kr?from=landing`;
}

/** 세 가지 묶음 카드 위의 3D 그림 */
function TrioArt({ id }: { id: (typeof TRIO)[number]["id"] }) {
  if (id === "site") {
    return <div className="l3-win"><i /><i /><i /></div>;
  }
  if (id === "members") {
    return (
      <>
        <Orb tone="blue" className="l3-p1 l3-bob" />
        <Orb tone="sky" className="l3-p2 l3-bob l3-d2" />
        <Orb tone="white" className="l3-p3 l3-bob l3-d3" />
        <Orb tone="navy" className="l3-p4 l3-bob" />
        <Orb tone="gold" className="l3-p5 l3-bob l3-d2" />
      </>
    );
  }
  return (
    <>
      <div className="l3-phone"><div><b /><b /><b /></div></div>
      <Orb tone="gold" className="l3-ping l3-bob" />
    </>
  );
}

export default async function LandingPage() {
  const churches = (await fetchPublicChurchList()).filter((c) => !TEST_CHURCH_SLUGS.includes(c.slug));
  // 앞의 4곳은 눌러서 둘러보는 예시, 나머지는 로고·이름만 보여준다.
  const picked = EXAMPLE_CHURCH_SLUGS.flatMap((slug) => churches.filter((c) => c.slug === slug));
  const examples = [...picked, ...churches.filter((c) => !picked.includes(c))].slice(0, 4);
  // 예시 카드 윗부분에 쓸 각 교회 홈 배너(첫 이미지, 없으면 첫 영상). 둘 다 없으면 로고만 보여준다.
  const exampleBanners = await Promise.all(
    examples.map(async (c): Promise<{ kind: "image" | "video"; url: string } | null> => {
      const banners = await fetchPublicBanners(c.slug);
      const image = banners.find((b) => b.imageUrl)?.imageUrl;
      if (image) return { kind: "image", url: image };
      const video = banners.find((b) => b.videoUrl)?.videoUrl;
      return video ? { kind: "video", url: video } : null;
    }),
  );
  const members = churches.filter((c) => !examples.includes(c));

  return (
    <div className="landing l3">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD) }}
      />
      <LandingNav />

      {/* 맨 위: 배너 이미지(문구가 이미지 안에 있어 자르지 않는다) + 그 아래 한 줄 제목·가입 버튼 */}
      <section className="l3-hero" data-section="hero" data-section-index={0}>
        {/* 모바일은 넘기는 배너 대신 세로 이미지 한 장 */}
        <div className="l3-hero-m">
          <Image src={bannerMobile} alt="온교회 — 5분 만에 만드는 교회 홈페이지. 온교회에서 시작하세요" priority sizes="(max-width: 760px) 100vw, 1px" placeholder="blur" />
        </div>
        <LandingBannerGallery
          banners={[
            { src: bannerImage, alt: "온교회 — 고르고, 조합하고, 우리 교회답게" },
            { src: bannerAllInOne, alt: "온교회 — 교회 운영을 한곳에서. 교회 홈페이지 · 성도 관리 · 교회 앱" },
            { src: bannerLaunch, alt: "온교회 — 5분 만에 만드는 교회 홈페이지" },
            { src: bannerTrial, alt: "온교회 — 7일 무료 체험" },
          ]}
        />
        <div className="l3-intro">
          <div className="l3-wrap l3-intro-inner">
            <div>
              <h1 className="l3-intro-title"><span className="l3-nb">교회 홈페이지·성도 관리·교회 앱,</span> <em className="l3-nb">월 1만원</em></h1>
              <p className="l3-intro-sub">
                7일 무료 체험, 카드 등록 없이 시작
                {churches.length > 0 && <> · {churches.length}개 교회 운영 중</>}
              </p>
            </div>
            <div className="l3-cta">
              <Link href="/signup" className="l3-btn l3-btn-dark">무료로 시작하기</Link>
              <a href="#demo" className="l3-btn l3-btn-line">실제 교회 둘러보기</a>
            </div>
          </div>
        </div>
      </section>

      <section className="l3-sec l3-steps-sec" data-section="how" data-section-index={1}>
        <div className="l3-wrap">
          <div className="l3-steps-head">
            <h2 className="l3-h2"><span className="l3-nb">가입하고 오픈까지,</span> <span className="l3-nb">5분이면 돼요</span></h2>
            <div className="l3-steps-art" aria-hidden="true">
              <span className="l3-floor" />
              <Orb tone="sky" className="l3-a1 l3-bob" />
              <Orb tone="navy" className="l3-a2 l3-bob l3-d3" />
              <Orb tone="gold" className="l3-a3 l3-bob" />
              <Orb tone="blue" className="l3-a4 l3-bob l3-d2" />
              <Cross3D />
            </div>
          </div>
          <ol className="l3-steps">
            {STEPS.map((s, i) => (
              <li key={s.title} className="l3-step">
                <span className="l3-step-num" aria-hidden="true">{i + 1}</span>
                <h3 className="l3-step-title">{s.title}</h3>
                <p className="l3-step-desc">{s.desc}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {churches.length > 0 && (
        <section id="demo" className="l3-sec l3-tint live-sites-l3" data-section="demo" data-section-index={2}>
          <div className="l3-wrap">
            <div className="l3-live-head">
              <h2 className="l3-h2">지금 운영 중인 교회</h2>
              <p className="l3-live-count">현재 <strong>{churches.length}개</strong> 교회가 온교회를 사용하고 있어요</p>
            </div>
            <div className="l3-live">
              {examples.map((c, i) => (
                <a key={c.id} href={churchUrl(c.slug)} className="l3-lc">
                  <span className={`l3-lc-shot${exampleBanners[i] ? " has-banner" : ""}`}>
                    {exampleBanners[i]?.kind === "image" && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img className="l3-lc-banner" src={exampleBanners[i]!.url} alt="" loading="lazy" decoding="async" />
                    )}
                    {exampleBanners[i]?.kind === "video" && (
                      // 영상은 용량이 커서 자동재생하지 않고 첫 장면만 보여준다.
                      <video className="l3-lc-banner" src={`${exampleBanners[i]!.url}#t=0.1`} muted playsInline preload="metadata" aria-hidden />
                    )}
                    <span className="l3-lc-logo">
                      {c.logoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={c.logoUrl} alt="" loading="lazy" decoding="async" />
                      ) : (
                        <span>{c.name.slice(0, 1)}</span>
                      )}
                    </span>
                  </span>
                  <span className="l3-lc-body">
                    <span className="l3-lc-name">{c.name}</span>
                    <span className="l3-lc-slug">{c.slug}.everychurch.co.kr</span>
                    <span className="l3-lc-go">둘러보기</span>
                  </span>
                </a>
              ))}
            </div>

            <div className="l3-live-cta">
              <p><span className="l3-nb">가입 후 교회 이름과 주소를 정해</span> <span className="l3-nb">홈페이지를 만들 수 있어요.</span></p>
              <Link href="/signup" className="l3-btn l3-btn-dark">우리 교회 홈페이지 만들기</Link>
            </div>

            {members.length > 0 && (
              <div className="live-members l3-members">
                <div className="live-members-scroll" role="region" aria-label="온교회와 함께하는 교회" tabIndex={0}>
                  {/* 모바일에서 끊김 없이 흐르도록 같은 목록을 한 번 더 이어 붙인다(PC·동작 줄이기에서는 숨김) */}
                  <div className="live-members-track" style={{ animationDuration: `${members.length * 3}s` }}>
                    {[false, true].map((isCopy) => (
                      <ul key={String(isCopy)} className="live-members-list" aria-hidden={isCopy || undefined}>
                        {members.map((c) => {
                          // 영어 이름이 비었거나 주소(slug)를 그대로 넣은 교회는 한글 이름만 보여준다.
                          const eng = c.eng?.trim();
                          return (
                            <li key={c.id} className="live-member">
                              <span className="live-member-logo">
                                {c.logoUrl ? (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img src={c.logoUrl} alt="" loading="lazy" decoding="async" />
                                ) : (
                                  <span className="live-card-logo-fallback">{c.name.slice(0, 1)}</span>
                                )}
                              </span>
                              <span className="live-member-text">
                                <span className="live-member-name">{c.name}</span>
                                {eng && eng !== c.slug && <span className="live-member-eng">{eng}</span>}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      <section id="features" className="l3-sec" data-section="features" data-section-index={3}>
        <div className="l3-wrap">
          <h2 className="l3-h2"><span className="l3-nb">세 가지를 따로</span> <span className="l3-nb">준비하지 마세요</span></h2>
          <p className="l3-lead">홈페이지를 만들고, 명부 프로그램을 사고, 앱을 외주 맡기던 일을 온교회 하나로 끝냅니다.</p>

          <p className="l3-sum">
            {TRIO.map((t, i) => (
              <span key={t.id} className="l3-sum-part">
                {i > 0 && <span className="l3-sum-op" aria-hidden="true">+</span>}
                {t.name}
              </span>
            ))}
            <span className="l3-sum-part">
              <span className="l3-sum-op" aria-hidden="true">=</span>
              <strong>월 1만원</strong>
            </span>
          </p>

          <div className="l3-trio">
            {TRIO.map((t) => (
              <article key={t.id} id={`trio-${t.id}`} className="l3-tc">
                <div className="l3-tc-art" aria-hidden="true"><TrioArt id={t.id} /></div>
                <h3 className="l3-tc-name">{t.name}</h3>
                <p className="l3-tc-lead">{t.lead}</p>
                <ul className="l3-tc-list">
                  {t.items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="l3-sec l3-tint" data-section="problem" data-section-index={4}>
        <div className="l3-wrap">
          <h2 className="l3-h2"><span className="l3-nb">교회 홈페이지,</span> <span className="l3-nb">만드는 것보다</span><br className="l3-pc" /> <span className="l3-nb">이어 가는 게</span> <span className="l3-nb">더 어렵습니다</span></h2>
          <div className="l3-prob">
            {PROBLEMS.map((p) => (
              <div key={p.title} className="l3-pb">
                <div className="l3-pb-q">
                  <h3 className="l3-pb-title">{p.title}</h3>
                  <p className="l3-pb-desc">{p.desc}</p>
                </div>
                <div className="l3-pb-a">
                  <span className="l3-pb-label">온교회는</span>
                  <p>{p.solve}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="pricing" className="l3-sec" data-section="pricing" data-section-index={5}>
        <div className="l3-wrap l3-price">
          <div className="l3-coin-stage" aria-hidden="true">
            <span className="l3-floor l3-floor-gold" />
            <Orb tone="sky" className="l3-c1 l3-bob" />
            <Orb tone="blue" className="l3-c2 l3-bob l3-d2" />
            <Coin3D />
          </div>
          <div>
            <h2 className="l3-h2"><span className="l3-nb">세 가지 모두,</span> <span className="l3-nb">한 달 1만원</span></h2>
            <div className="l3-amount"><strong>₩10,000</strong><span>/ 월</span></div>
            <p className="l3-lead">교회 규모와 상관없이 같은 가격입니다. <span className="l3-nb">홈페이지·성도 관리·교회 앱이</span> 모두 들어 있고, 추가 결제는 없습니다.</p>
            <ul className="l3-feat">
              {[
                "교회 홈페이지 8종 페이지와 네이버·구글 검색 최적화",
                "성도 명부·직분·가족관계·심방 기록",
                "예배별 출석 체크와 성도별 출석 현황",
                "아이폰·안드로이드 교회 앱과 새 글 알림",
                "성도 교제 게시판과 댓글",
                "주소 즉시 발급, 보안 인증서 자동 적용",
              ].map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
            <HideWhenAuthed>
              <Link href="/signup" className="l3-btn l3-btn-dark l3-btn-wide">7일 무료로 시작</Link>
              <p className="l3-price-note">사이트 운영을 시작하면 7일 무료 체험이 자동으로 시작됩니다.</p>
            </HideWhenAuthed>
          </div>
        </div>
      </section>

      <section className="l3-sec l3-tint" data-section="faq" data-section-index={6}>
        <div className="l3-wrap l3-narrow">
          <h2 className="l3-h2">자주 묻는 질문</h2>
          <div className="l3-faq">
            {FAQ.map((f, i) => (
              <details key={i}>
                <summary>{f.q}</summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section id="cta" className="l3-end" data-section="cta" data-section-index={7}>
        <div className="l3-wrap">
          <h2 className="l3-h2"><span className="l3-nb">홈페이지부터 교회 앱까지,</span> <span className="l3-nb">오늘 바로 시작하세요</span></h2>
          <p className="l3-end-desc"><span className="l3-nb">월 1만원, 첫 7일 무료.</span> <span className="l3-nb">가입 후 5분이면 홈페이지와 앱이 함께 열립니다.</span></p>
          <HideWhenAuthed>
            <Link href="/signup" className="l3-btn l3-btn-dark">체험 시작하기</Link>
          </HideWhenAuthed>
          <ShowWhenAuthed>
            <a href={buildAdminUrl()} className="l3-btn l3-btn-dark">관리자 페이지로</a>
          </ShowWhenAuthed>
        </div>
        <OrbRibbon />
      </section>

      <LandingFooter />
      <ContactSticky />
      <SectionTracker />
      <LandingTracker />
    </div>
  );
}
