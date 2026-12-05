"use client";

import { useEffect, useState } from "react";
import { ApiError, onchurchMaster, type LandingStats, type LandingStatsParams } from "@/lib/api-client";
import { CONVERSION_VERSIONS, STRATEGY_HISTORY, type StrategyEntry } from "./landing-strategy-history";

// 이보다 적으면 한두 명 차이로 비율이 크게 흔들려 결론을 내지 않는다.
const MIN_SAMPLE = 100;

// 나간 유형(서로 겹치지 않음). check 는 원인 단정이 아니라 먼저 확인해 볼 곳이다.
const OUTCOMES: { key: string; label: string; check: string }[] = [
  { key: "bounced", label: "10초 안에 나감", check: "광고 문구와 랜딩 첫 화면의 내용이 맞는지, 화면이 늦게 뜨지 않는지 확인해 보세요." },
  { key: "first_screen", label: "첫 화면만 보고 나감", check: "첫 화면만 보고도 무엇을 얻는지 알 수 있는지, 아래에 내용이 더 있다는 게 보이는지 확인해 보세요." },
  { key: "browsed", label: "둘러봤지만 버튼을 안 누름", check: "아래 '랜딩 섹션'에서 마지막으로 많이 본 곳과 그 근처의 가입 버튼을 확인해 보세요." },
  { key: "viewed_site", label: "예시 교회로 나가서 가입 안 함", check: "예시 교회를 본 뒤 가입으로 돌아올 길이 잘 보이는지 확인해 보세요." },
  { key: "contacted", label: "문의를 누르고 가입 안 함", check: "자주 받는 문의를 랜딩에서 미리 답하고 있는지 확인해 보세요." },
  { key: "clicked_only", label: "가입 버튼을 눌렀지만 가입 화면을 못 봄", check: "가입 화면이 늦게 뜨거나 열리지 않는 환경이 있는지 확인해 보세요." },
  { key: "link_sent", label: "가입 링크 문자를 받고 나감", check: "위 '가입 링크 문자'에서 문자 링크로 돌아와 가입한 사람이 있는지 확인해 보세요." },
  { key: "signup_left", label: "가입하다가 나감", check: "아래 '가입 단계'와 '멈춘 입력칸', '가입 중 오류'를 확인해 보세요." },
];

const DIMENSIONS: { key: string; label: string; names?: Record<string, string>; ordered?: boolean }[] = [
  { key: "channel", label: "방문 경로" },
  { key: "campaign", label: "광고 캠페인" },
  { key: "content", label: "광고 소재" },
  { key: "environment", label: "접속 환경" },
  { key: "version", label: "전환 버전" },
  { key: "load", label: "화면 뜨는 속도", names: { fast: "2초 미만", normal: "2~4초", slow: "4초 이상" } },
  { key: "revisit", label: "재방문", names: { once: "한 번만 방문", returning: "다시 방문" } },
  {
    key: "weekday",
    label: "요일",
    names: { 1: "월", 2: "화", 3: "수", 4: "목", 5: "금", 6: "토", 7: "일" },
    ordered: true,
  },
  {
    key: "hour",
    label: "시간대",
    names: Object.fromEntries([0, 3, 6, 9, 12, 15, 18, 21].map((h) => [h, `${h}~${h + 3}시`])),
    ordered: true,
  },
];

const CLICK_NAMES: Record<string, string> = {
  click_signup: "가입",
  click_contact: "문의",
  click_site: "외부 사이트",
  click_other: "기타",
  click_signup_link: "가입 링크 열기",
  click_signup_link_sent: "가입 링크 문자 받음",
};

// 가입하지 않은 사람이 가입 화면에 머문 시간
const LEFT_TIMES = [
  { key: "under3", label: "3초 미만" },
  { key: "under10", label: "3~10초" },
  { key: "under30", label: "10~30초" },
  { key: "over30", label: "30초 이상" },
];

function kstDay(daysAgo = 0): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(Date.now() - daysAgo * 86_400_000);
}

function num(n: number): string {
  return n.toLocaleString("ko-KR");
}

function pct(part: number, whole: number): string {
  if (whole === 0) return "-";
  const rate = (part / whole) * 100;
  return `${rate > 0 && rate < 10 ? rate.toFixed(1) : Math.round(rate)}%`;
}

function duration(seconds: number | null): string {
  if (seconds === null) return "-";
  if (seconds < 60) return `${Math.round(seconds)}초`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}분 ${Math.round(seconds % 60)}초`;
  if (seconds < 86_400) return `${(seconds / 3600).toFixed(1)}시간`;
  return `${(seconds / 86_400).toFixed(1)}일`;
}

function shortDate(iso: string): string {
  return new Date(iso).toLocaleString("ko-KR", {
    timeZone: "Asia/Seoul",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function LandingStatsFeature() {
  const [params, setParams] = useState<LandingStatsParams>({
    from: kstDay(6),
    to: kstDay(),
    channel: "",
    environment: "",
    version: "",
  });
  const [result, setResult] = useState<{ params: LandingStatsParams; data?: LandingStats; error?: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    onchurchMaster
      .getLandingStats(params)
      .then((res) => {
        if (!cancelled) setResult({ params, data: res.report });
      })
      .catch((err) => {
        if (!cancelled) setResult({ params, error: err instanceof ApiError ? err.message : "지표를 불러오지 못했습니다." });
      });
    return () => {
      cancelled = true;
    };
  }, [params]);

  const loading = result?.params !== params;
  const data = result?.data;
  const set = (patch: Partial<LandingStatsParams>) => setParams((p) => ({ ...p, ...patch }));
  const control =
    "min-w-0 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm focus:border-gray-900 focus:outline-none";

  return (
    <div className="max-w-5xl">
      <h2 className="text-xl font-bold text-gray-900">전환 분석</h2>
      <p className="mt-1 text-sm text-gray-500">
        랜딩에 들어온 사람이 어디서 나가는지 봅니다. 같은 브라우저는 7일 동안 방문자 1명으로 세고, 로그인한 사람은 뺍니다.
      </p>

      <StrategyHistory />

      <div className="mt-4 flex flex-wrap gap-2">
        {[
          { label: "오늘", days: 0 },
          { label: "7일", days: 6 },
          { label: "30일", days: 29 },
        ].map((p) => {
          const active = params.from === kstDay(p.days) && params.to === kstDay();
          return (
            <button
              key={p.label}
              type="button"
              aria-pressed={active}
              onClick={() => set({ from: kstDay(p.days), to: kstDay() })}
              className={`rounded-lg border px-3 py-2 text-sm font-medium ${
                active ? "border-gray-900 bg-gray-900 text-white" : "border-gray-300 bg-white text-gray-600"
              }`}
            >
              {p.label}
            </button>
          );
        })}
        <input
          type="date"
          aria-label="시작일"
          value={params.from}
          max={params.to}
          onChange={(e) => e.target.value && set({ from: e.target.value })}
          className={control}
        />
        <input
          type="date"
          aria-label="종료일"
          value={params.to}
          min={params.from}
          max={kstDay()}
          onChange={(e) => e.target.value && set({ to: e.target.value })}
          className={control}
        />
        <select aria-label="방문 경로" value={params.channel} onChange={(e) => set({ channel: e.target.value })} className={control}>
          <option value="">모든 방문 경로</option>
          {withSelected(data?.options.channels, params.channel).map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
        <select
          aria-label="접속 환경"
          value={params.environment}
          onChange={(e) => set({ environment: e.target.value })}
          className={control}
        >
          <option value="">모든 접속 환경</option>
          {withSelected(data?.options.environments, params.environment).map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
        <select
          aria-label="전환 버전"
          value={params.version}
          onChange={(e) => set({ version: e.target.value })}
          className={`${control} max-w-full`}
        >
          <option value="">모든 전환 버전</option>
          {versionOptions(data, params.version).map((v) => (
            <option key={v} value={v}>
              {versionName(data, v)}
            </option>
          ))}
        </select>
      </div>

      {loading && <p className="mt-6 text-sm text-gray-500">불러오는 중…</p>}
      {!loading && result?.error && (
        <div className="mt-6 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{result.error}</div>
      )}
      {data && (
        <div className={loading ? "opacity-50" : ""}>
          <Report data={data} />
        </div>
      )}
    </div>
  );
}

const STATUS_LABEL: Record<StrategyEntry["status"], { text: string; className: string }> = {
  measuring: { text: "측정 중", className: "bg-amber-100 text-amber-800" },
  done: { text: "결과 확인", className: "bg-emerald-100 text-emerald-800" },
  setup: { text: "측정 준비", className: "bg-gray-100 text-gray-600" },
};

function StrategyHistory() {
  const [latest] = STRATEGY_HISTORY;
  return (
    <details className="mt-4 rounded-xl border border-gray-200 bg-white px-5 py-4">
      <summary className="cursor-pointer text-sm font-bold text-gray-700">
        전략 히스토리 <span className="font-normal text-gray-500">· 최근: {latest.date} {latest.title}</span>
      </summary>
      <ol className="mt-4 space-y-5 border-l border-gray-200 pl-5">
        {STRATEGY_HISTORY.map((entry) => (
          <li key={`${entry.date}-${entry.title}`} className="relative">
            <span className="absolute -left-[25px] top-1.5 h-2 w-2 rounded-full bg-gray-400" aria-hidden="true" />
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-gray-500">{entry.date}</span>
              <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${STATUS_LABEL[entry.status].className}`}>
                {STATUS_LABEL[entry.status].text}
              </span>
            </div>
            <h4 className="mt-1 text-sm font-bold text-gray-900">{entry.title}</h4>
            <dl className="mt-1.5 space-y-1 text-sm text-gray-700">
              <div><dt className="inline font-medium text-gray-500">근거 </dt><dd className="inline">{entry.basis}</dd></div>
              <div><dt className="inline font-medium text-gray-500">변경 </dt><dd className="inline">{entry.change}</dd></div>
              {entry.result && (
                <div><dt className="inline font-medium text-gray-500">판단 </dt><dd className="inline">{entry.result}</dd></div>
              )}
            </dl>
          </li>
        ))}
      </ol>
    </details>
  );
}

// 기간을 바꿔 고른 값이 선택지에서 사라져도 지금 걸린 조건이 보이게 한다.
function withSelected(values: string[] | undefined, selected: string): string[] {
  const list = values ?? [];
  return selected && !list.includes(selected) ? [selected, ...list] : list;
}

// 이름을 붙인 전환 버전은 기간 안에 방문이 없어도 고를 수 있게 함께 보여준다(새 버전은 맨 위).
function versionOptions(data: LandingStats | undefined, selected: string): string[] {
  const seen = data?.options.versions.map((v) => v.version) ?? [];
  const named = CONVERSION_VERSIONS.map((v) => v.id);
  return withSelected([...named, ...seen.filter((v) => !named.includes(v))], selected);
}

function versionName(data: LandingStats | undefined, version: string): string {
  const named = CONVERSION_VERSIONS.find((x) => x.id === version);
  if (named) return `${named.name} · ${named.since.slice(5).replace("-", "/")}부터 · ${named.summary}`;
  const v = data?.options.versions.find((x) => x.version === version);
  return v ? `${shortDate(v.firstSeenAt)}부터 · ${v.headline.slice(0, 24)} (${version})` : version;
}

function Report({ data }: { data: LandingStats }) {
  const { summary, direct } = data;
  const total = summary.visitors;

  if (total === 0) {
    return (
      <div className="mt-6 rounded-xl border border-gray-200 bg-white px-5 py-8 text-sm text-gray-600">
        {data.trackingSince
          ? `이 조건에 맞는 랜딩 방문이 없습니다. 기록은 ${shortDate(data.trackingSince)}부터 있습니다.`
          : "아직 기록이 없습니다. 이 기능을 배포한 뒤의 방문부터 쌓입니다."}
        {direct.visitors > 0 && <DirectNote direct={direct} />}
      </div>
    );
  }

  const outcomes = OUTCOMES.map((o) => ({
    ...o,
    visitors: data.outcomes.find((x) => x.outcome === o.key)?.visitors ?? 0,
  }));
  const left = total - summary.completed;
  const biggest = outcomes.reduce((a, b) => (b.visitors > a.visitors ? b : a));
  const funnel = [
    { key: "landing", label: "랜딩 방문", visitors: total, stoppedHere: total - summary.started },
    ...data.steps,
    { key: "done", label: "가입 완료", visitors: summary.completed, stoppedHere: 0 },
  ];

  return (
    <div className="mt-6 space-y-8">
      {data.trackingSince && (
        <p className="text-xs text-gray-500">기록 시작: {shortDate(data.trackingSince)} (그 전 방문은 포함되지 않습니다)</p>
      )}

      <section className="rounded-xl bg-gray-900 px-5 py-4 text-white">
        {total < MIN_SAMPLE ? (
          <>
            <h3 className="text-base font-bold">아직 결론을 내기에는 방문자가 적습니다</h3>
            <p className="mt-1 text-sm text-gray-300">
              지금 {num(total)}명입니다. {MIN_SAMPLE}명이 넘으면 가장 많이 나가는 곳을 여기에 보여드립니다.
            </p>
          </>
        ) : left === 0 ? (
          <h3 className="text-base font-bold">이 조건의 방문자가 모두 가입했습니다</h3>
        ) : (
          <>
            <h3 className="text-base font-bold">
              가입하지 않은 사람 중 가장 많은 유형: {biggest.label} ({pct(biggest.visitors, left)})
            </h3>
            <p className="mt-1 text-sm text-gray-300">{biggest.check}</p>
          </>
        )}
      </section>

      <section>
        <Heading title="한눈에 보기" note="비율은 모두 랜딩 방문자 기준" />
        <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="랜딩 방문자" value={`${num(total)}명`} />
          <Stat label="가입 버튼 누름" value={pct(summary.clicked, total)} sub={`${num(summary.clicked)}명`} />
          <Stat label="가입 화면 봄" value={pct(summary.started, total)} sub={`${num(summary.started)}명`} />
          <Stat label="가입 완료" value={pct(summary.completed, total)} sub={`${num(summary.completed)}명`} />
          <Stat label="랜딩에 머문 시간" value={duration(summary.medianSeconds)} sub="중간값" />
          <Stat
            label="첫 화면이 뜬 시간"
            value={summary.medianLoadMs === null ? "-" : `${(summary.medianLoadMs / 1000).toFixed(1)}초`}
            sub="중간값"
          />
          <Stat label="가입 버튼 누르기까지" value={duration(summary.medianSecondsToClick)} sub="누른 사람의 중간값" />
          <Stat label="가입 화면에서 완료까지" value={duration(summary.medianSecondsToComplete)} sub="완료한 사람의 중간값" />
        </div>
        {direct.visitors > 0 && <DirectNote direct={direct} />}
        {data.signupLink && (data.signupLink.opened > 0 || data.signupLink.returned > 0 || (data.signupLink.signedUpByPhone ?? 0) > 0) && <SignupLinkNote link={data.signupLink} />}
      </section>

      <section>
        <Heading title="가입하지 않은 사람은 어떻게 나갔나" note="한 사람은 한 유형에만 들어갑니다" />
        <Card>
          {outcomes.map((o) => (
            <Bar key={o.key} label={o.label} value={o.visitors} max={left} text={`${num(o.visitors)}명 · ${pct(o.visitors, left)}`} />
          ))}
        </Card>
      </section>

      <section>
        <Heading title="가입 단계" note="멈춤 = 가입하지 않은 사람이 마지막으로 도달한 단계" />
        <Card>
          {funnel.map((s, i) => (
            <Bar
              key={s.key}
              label={s.label}
              value={s.visitors}
              max={total}
              text={`${num(s.visitors)}명${i > 0 ? ` · 앞 단계의 ${pct(s.visitors, funnel[i - 1].visitors)}` : ""}`}
              sub={s.stoppedHere > 0 ? `여기서 멈춤 ${num(s.stoppedHere)}명` : undefined}
            />
          ))}
        </Card>
      </section>

      {data.signup && <SignupVisits signup={data.signup} started={summary.started} />}

      <section>
        <Heading title="랜딩 섹션" note="마지막으로 봄 = 가입 버튼을 누르거나 가입 화면을 보지 않은 사람 기준" />
        {data.sections && (
          <>
            <p className="mt-1 text-xs text-gray-500">
              섹션은 버전마다 달라 한 버전만 보여줍니다: {versionName(data, data.sections.version)}, 방문자{" "}
              {num(data.sections.visitors)}명
            </p>
            <Card>
              {data.sections.items.map((s) => (
                <Bar
                  key={s.key}
                  label={s.label}
                  value={s.visitors}
                  max={data.sections?.visitors ?? 0}
                  text={`${pct(s.visitors, data.sections?.visitors ?? 0)}가 봄 · 평균 ${duration(s.avgSeconds)}`}
                  sub={s.stoppedHere > 0 ? `마지막으로 봄 ${num(s.stoppedHere)}명` : undefined}
                />
              ))}
            </Card>
          </>
        )}
      </section>

      <section>
        <Heading title="누른 버튼" note="같은 버튼은 방문당 한 번 집계하며, 가입은 같은 방문의 기록을 보여줍니다." />
        <Table
          head={["버튼", "위치", "종류", "누른 사람", "그중 가입 화면 도달", "그중 가입 완료"]}
          rows={data.clicks.map((c) => [
            c.label,
            c.section ?? "-",
            CLICK_NAMES[c.name] ?? c.name,
            `${num(c.visitors)}명`,
            c.started == null ? "-" : `${num(c.started)}명 (${pct(c.started, c.visitors)})`,
            `${num(c.completed)}명 (${pct(c.completed, c.visitors)})`,
          ])}
          empty="누른 버튼이 없습니다."
        />
      </section>

      <div className="grid gap-8 lg:grid-cols-2">
        <section>
          <Heading title="멈춘 입력칸" note="입력한 내용은 저장하지 않습니다" />
          <Table
            head={["입력칸", "누르거나 입력", "여기서 멈춤"]}
            rows={data.fields.map((f) => [f.label, `${num(f.visitors)}명`, `${num(f.stoppedHere)}명`])}
            empty="누르거나 입력한 칸이 없습니다."
          />
        </section>
        <section>
          <Heading title="가입 중 오류" note="같은 오류는 1명당 한 번" />
          <Table
            head={["오류", "겪은 사람", "그래도 가입"]}
            rows={data.errors.map((e) => [e.label, `${num(e.visitors)}명`, `${num(e.completed)}명`])}
            empty="기록된 오류가 없습니다."
          />
        </section>
      </div>

      <Breakdown data={data} />

      <section>
        <Heading title="날짜별" note="방문을 시작한 날 기준, 방문이 없는 날은 빠집니다" />
        <Table
          head={["날짜", "방문자", "가입 화면 봄", "가입 완료"]}
          rows={[...data.daily]
            .reverse()
            .map((d) => [
              d.date,
              `${num(d.visitors)}명`,
              `${num(d.started)}명 (${pct(d.started, d.visitors)})`,
              `${num(d.completed)}명 (${pct(d.completed, d.visitors)})`,
            ])}
          empty="기록이 없습니다."
        />
      </section>
    </div>
  );
}

function SignupVisits({ signup, started }: { signup: NonNullable<LandingStats["signup"]>; started: number }) {
  const times = LEFT_TIMES.map((t) => ({
    ...t,
    visitors: signup.leftTimes.find((x) => x.bucket === t.key)?.visitors ?? 0,
    touched: signup.leftTimes.find((x) => x.bucket === t.key)?.touched ?? 0,
  }));
  const left = times.reduce((sum, t) => sum + t.visitors, 0);

  return (
    <section>
      <Heading title="가입 화면에 들어온 경로와 머문 시간" note="처음 들어온 경로 기준, 30초 넘게 조작이 없으면 시간을 세지 않음" />
      <p className="mt-1 text-xs text-gray-500">
        가입 화면을 본 {num(started)}명 중 {num(signup.measured)}명의 기록입니다. 이 기록을 시작하기 전의 방문은 빠집니다.
      </p>
      <Table
        head={["들어온 경로", "위치", "들어온 사람", "머문 시간(중간값)", "입력칸을 누르거나 입력", "가입 완료"]}
        rows={signup.entries.map((e) => [
          e.label,
          e.section ?? "-",
          `${num(e.visitors)}명`,
          duration(e.medianSeconds),
          `${num(e.touched)}명 (${pct(e.touched, e.visitors)})`,
          `${num(e.completed)}명 (${pct(e.completed, e.visitors)})`,
        ])}
        empty="아직 기록이 없습니다."
      />
      {left > 0 && (
        <>
          <p className="mt-4 text-xs text-gray-500">가입하지 않은 {num(left)}명이 가입 화면에 머문 시간</p>
          <Card>
            {times.map((t) => (
              <Bar
                key={t.key}
                label={t.label}
                value={t.visitors}
                max={left}
                text={`${num(t.visitors)}명 · ${pct(t.visitors, left)}`}
                sub={t.touched > 0 ? `그중 입력칸을 누르거나 입력 ${num(t.touched)}명` : undefined}
              />
            ))}
          </Card>
        </>
      )}
    </section>
  );
}

function Breakdown({ data }: { data: LandingStats }) {
  const [key, setKey] = useState("channel");
  const dimension = DIMENSIONS.find((d) => d.key === key) ?? DIMENSIONS[0];
  const rows = data.breakdowns.filter((b) => b.dimension === dimension.key);
  if (dimension.ordered) rows.sort((a, b) => Number(a.value) - Number(b.value));
  const name = (value: string) =>
    dimension.key === "version" ? versionName(data, value) : (dimension.names?.[value] ?? value);

  return (
    <section>
      <Heading title="나눠서 비교" note={`방문자가 ${MIN_SAMPLE}명보다 적은 줄은 흐리게 표시`} />
      <div className="mt-3 flex flex-wrap gap-1.5">
        {DIMENSIONS.map((d) => (
          <button
            key={d.key}
            type="button"
            aria-pressed={d.key === key}
            onClick={() => setKey(d.key)}
            className={`rounded-full px-3 py-1.5 text-xs font-semibold ${
              d.key === key ? "bg-gray-900 text-white" : "bg-gray-200 text-gray-700"
            }`}
          >
            {d.label}
          </button>
        ))}
      </div>
      <Table
        head={[dimension.label, "방문자", "10초 안에 나감", "가입 버튼", "가입 화면", "가입 완료"]}
        rows={rows.map((r) => [
          name(r.value),
          `${num(r.visitors)}명`,
          pct(r.bounced, r.visitors),
          pct(r.clicked, r.visitors),
          pct(r.started, r.visitors),
          `${pct(r.completed, r.visitors)} (${num(r.completed)}명)`,
        ])}
        faded={rows.map((r) => r.visitors < MIN_SAMPLE)}
        empty={
          key === "campaign" || key === "content"
            ? "기록이 없습니다. 광고 링크에 utm_campaign(캠페인)·utm_content(소재)를 붙이면 나타납니다."
            : "기록이 없습니다."
        }
      />
      {key === "channel" && (
        <p className="mt-2 text-xs leading-relaxed text-gray-500">
          인스타그램·페이스북은 광고와 일반 게시물 링크를 자동으로 구분할 수 없습니다. 광고 링크 끝에
          <code className="mx-1 break-all rounded bg-gray-100 px-1">
            ?utm_source=instagram&amp;utm_medium=paid&amp;utm_campaign=캠페인이름&amp;utm_content=소재이름
          </code>
          을 붙이면 광고, 캠페인, 소재별로 나뉩니다.
        </p>
      )}
    </section>
  );
}

function DirectNote({ direct }: { direct: LandingStats["direct"] }) {
  return (
    <p className="mt-3 text-xs text-gray-500">
      랜딩을 보지 않고 가입 화면으로 바로 온 사람은 위 숫자에서 뺐습니다: {num(direct.visitors)}명 중{" "}
      {num(direct.completed)}명 가입 (전환 버전 조건은 적용되지 않음)
    </p>
  );
}

/** 가입 1단계 '가입 링크 문자로 받기'(인스타·페이스북 앱, 2026-12-05~) */
function SignupLinkNote({ link }: { link: NonNullable<LandingStats["signupLink"]> }) {
  return (
    <div className="mt-3 rounded-lg border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-700">
      <b className="text-gray-900">가입 링크 문자</b> — 버튼 누름 {num(link.opened)}명 → 문자 받음 {num(link.sent)}명 · 문자 링크로 돌아옴{" "}
      {num(link.returned)}명 → 가입 시작 {num(link.returnedStarted)}명 → 가입 완료 {num(link.returnedCompleted)}명
      {link.signedUpByPhone !== undefined && (
        <>
          {" "}· <b className="text-gray-900">문자 받은 번호로 가입 {num(link.signedUpByPhone)}명</b>
        </>
      )}
      <p className="mt-1 text-xs text-gray-500">
        돌아온 방문·번호 가입은 기간만 적용됩니다(다른 기기에서 열면 새 방문으로 잡혀 전환 버전·접속 환경이 다를 수 있음). 번호 가입은 주소를 직접 쳐서 온 사람도 셉니다.
      </p>
    </div>
  );
}

function Heading({ title, note }: { title: string; note: string }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-3">
      <h3 className="text-sm font-bold text-gray-700">{title}</h3>
      <span className="text-xs text-gray-500">{note}</span>
    </div>
  );
}

function Card({ children }: { children: React.ReactNode }) {
  return <div className="mt-3 space-y-4 rounded-xl border border-gray-200 bg-white px-5 py-5">{children}</div>;
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl border border-gray-200 bg-white px-4 py-4">
      <div className="text-xs text-gray-500">{label}</div>
      <div className="mt-1 text-xl font-bold text-gray-900">{value}</div>
      {sub && <div className="mt-0.5 text-xs text-gray-500">{sub}</div>}
    </div>
  );
}

function Bar({ label, value, max, text, sub }: { label: string; value: number; max: number; text: string; sub?: string }) {
  return (
    <div title={`${label}: ${text}${sub ? `, ${sub}` : ""}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
        <span className="font-medium text-gray-800">{label}</span>
        <span className="text-gray-600">{text}</span>
      </div>
      <div className="mt-1.5 h-2 rounded bg-gray-100">
        <div
          className="h-2 rounded-r bg-gray-900"
          style={{ width: `${max > 0 ? (value / max) * 100 : 0}%`, minWidth: value > 0 ? 2 : 0 }}
        />
      </div>
      {sub && <div className="mt-1 text-xs text-gray-500">{sub}</div>}
    </div>
  );
}

function Table({ head, rows, empty, faded }: { head: string[]; rows: string[][]; empty: string; faded?: boolean[] }) {
  if (rows.length === 0) {
    return <p className="mt-3 rounded-xl border border-gray-200 bg-white px-5 py-6 text-sm text-gray-500">{empty}</p>;
  }
  return (
    <div className="mt-3 overflow-x-auto rounded-xl border border-gray-200 bg-white">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-gray-200 text-left text-xs text-gray-500">
            {head.map((h) => (
              <th key={h} className="whitespace-nowrap px-4 py-3 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {rows.map((row, i) => (
            <tr key={i} className={faded?.[i] ? "text-gray-400" : "text-gray-800"}>
              {row.map((cell, j) => (
                <td key={j} className={`px-4 py-3 ${j === 0 ? "min-w-36 break-words font-medium" : "whitespace-nowrap tabular-nums"}`}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
