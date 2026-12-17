export type Brand = {
  name: string;
  eng: string;
  tagline: string;
  address: string;
  phone: string;
  email: string;
  representative: string;
  businessNo: string;
  logoUrl: string | null;
  // 로고+교회 이름이 한 장에 담긴 가로형 이미지. 있으면 상단 메뉴에서 로고·이름 텍스트 대신 이 이미지만 보인다.
  brandImageUrl: string | null;
};

export type NavItem = {
  id: string;
  label: string;
  href: string;
  children?: string[];
};

// 커스텀 페이지 네비 항목의 id 접두사. 고정 페이지 id와 섞이지 않게 하고,
// enabledPages 필터를 통과시켜야 하는지 판단하는 기준이 된다(노출 여부는 서버가 이미 걸러 보낸다).
// 클라이언트 컴포넌트(nav/footer)에서도 쓰므로 서버 전용 모듈이 아닌 여기에 둔다.
export const CUSTOM_NAV_PREFIX = "custom:";

export function isCustomNavId(id: string): boolean {
  return id.startsWith(CUSTOM_NAV_PREFIX);
}

export type HeroFeature = {
  tag: string;
  title: string;
  desc: string;
  meta: string;
};

export type NewsItem = {
  day: string;
  mon: string;
  title: string;
  cat: string;
};

export type WorshipService = {
  tag: "WEEK" | "DAILY";
  name: string;
  time: string;
  meta: string;
  feat?: boolean;
};

export type Sermon = {
  series: string;
  title: string;
  pastor: string;
  date: string;
  duration: string;
  videoUrl?: string | null;
  grad: "ph-grad-1" | "ph-grad-2" | "ph-grad-3" | "ph-grad-4";
};

export type Department = {
  tag: string;
  name: string;
  age: string;
  leader: string;
  count: number;
};

export type SmallGroup = {
  name: string;
  count: number;
  meta: string;
};

export type Notice = {
  num: string;
  cat: string;
  title: string;
  author: string;
  date: string;
  pinned?: boolean;
};

export type EventItem = {
  date: string;
  title: string;
  meta: string;
};

export type GalleryItem = {
  title: string;
  date: string;
  grad: "ph-grad-1" | "ph-grad-2" | "ph-grad-3" | "ph-grad-4";
  photo?: string;
};

export type BibleToday = {
  day: number;
  title: string;
  passages: string[];
  progress: number;
  streak: number;
  totalDays: number;
};

export type QtStep = {
  step: string;
  q: string;
};

export type Pastor = {
  name: string;
  role: string;
  eng: string;
  message: string;
  longMessage: string;
  photo?: string;
};

export type VisionItem = {
  ko: string;
  en: string;
  desc: string;
};

export type HistoryItem = {
  y: string;
  t: string;
  d: string;
};

export type StaffMember = {
  name: string;
  role: string;
  area: string;
  photo?: string;
};

export type Transportation = {
  tag: string;
  icon: string;
  title: string;
  desc: string;
};

export type VerseOfWeek = {
  text: string;
  ref: string;
};

export type CalendarConfig = {
  year: number;
  month: number;
  today: number;
  eventDays: number[];
};

export type SiteData = {
  brand: Brand;
  nav: NavItem[];
  hero: { feature: HeroFeature; sideList: NewsItem[] };
  worshipServices: WorshipService[];
  sermons: Sermon[];
  sermonFilters: string[];
  departments: Department[];
  smallGroups: SmallGroup[];
  notices: Notice[];
  noticeCategories: string[];
  events: EventItem[];
  galleries: GalleryItem[];
  galleryCategories: string[];
  bibleToday: BibleToday;
  qt: QtStep[];
  pastor: Pastor;
  vision: VisionItem[];
  history: HistoryItem[];
  staff: StaffMember[];
  transportation: Transportation[];
  verseOfWeek: VerseOfWeek;
  calendar: CalendarConfig;
  footerNav: Record<string, string[]>;
};
