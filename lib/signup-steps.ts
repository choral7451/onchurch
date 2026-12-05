// 가입 단계 구성 — 가입 화면(app/signup/form.tsx)과 랜딩 버전(components/marketing/landing-tracker.tsx)이 함께 쓴다.

// 각 단계 상단 헤더(제목 + 한 줄 설명). index 0~3이 4단계와 1:1.
export const STEP_HEAD: { title: string; sub: string }[] = [
  { title: "교회 이름", sub: "홈페이지에 표시할 교회 이름부터 알려주세요." },
  { title: "담임목사님과 홈페이지 주소", sub: "담임목사님 성함과 사용할 인터넷 주소를 입력해주세요." },
  { title: "교회 연락처", sub: "홈페이지에 표시할 대표 연락처와 주소예요." },
  { title: "본인 인증 및 약관 동의", sub: "마지막이에요! 휴대폰 인증만 하면 가입이 완료됩니다." },
];

// GA4 가입 퍼널용 단계 식별자(step_index와 1:1). gtag는 랜딩 도메인에서만 로드되므로
// 없으면 조용히 무시된다. GA 탐색에서 signup_step(step_id 순서) → sign_up 으로 이탈 단계를 본다.
export const SIGNUP_STEP_IDS = ["basic", "site", "contact", "verify"] as const;

// 전환 분석은 랜딩과 가입 화면을 한 묶음 버전으로 본다. 단계 이름·제목이 바뀌면 이 값이 바뀌어 랜딩 버전도 새로 생긴다.
// 입력칸만 다른 단계로 옮길 때는 제목도 함께 바꿔야 버전이 나뉜다.
// 단계 밖의 기능을 넣고 따로 비교하려면 SIGNUP_FORM_FEATURES 에 이름을 더한다.
// signup-link: 인스타 앱에서 가입 1단계에 '가입 링크 문자로 받기'를 보여줌 (2026-12-05, v3)
const SIGNUP_FORM_FEATURES = ["signup-link"];
export const SIGNUP_FORM_SIGNATURE = JSON.stringify([...STEP_HEAD.map((h, i) => [SIGNUP_STEP_IDS[i], h.title]), ...SIGNUP_FORM_FEATURES]);
