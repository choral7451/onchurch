"use client";

import { useEffect, useMemo, useState } from "react";
import { ApiError, onchurchMaster, type AlimtalkTemplate, type BulkSmsResult, type SmsTemplate } from "@/lib/api-client";
import { SmsHistoryFeature } from "./sms-history";
import { OwnerPicker } from "./owner-picker";

const SMS_CONTENT_MAX_BYTES = 2000;

// 한글 등 멀티바이트 문자는 2바이트, ASCII는 1바이트로 계산 (국내 문자 발송 바이트 기준).
function smsByteLength(text: string): number {
  let bytes = 0;
  for (const ch of text) {
    bytes += ch.charCodeAt(0) > 0x7f ? 2 : 1;
  }
  return bytes;
}

// 붙여넣은 텍스트(줄바꿈/쉼표/세미콜론/공백 구분)에서 휴대폰 번호 목록을 추출한다. 숫자만 남기고 중복 제거.
function parseRecipients(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const piece of raw.split(/[\s,;]+/)) {
    const phone = piece.replace(/[^0-9]/g, "");
    if (!phone) continue;
    if (seen.has(phone)) continue;
    seen.add(phone);
    out.push(phone);
  }
  return out;
}

const digitsOf = (phone: string) => phone.replace(/[^0-9]/g, "");

type SendState = "idle" | "sending" | "done" | "error";
type Channel = "sms" | "alimtalk";

// CoolSMS 검수 상태 코드 → 화면 표시.
const ALIMTALK_STATUS_LABEL: Record<string, string> = {
  APPROVED: "승인",
  PENDING: "검수 대기",
  INSPECTING: "검수 중",
  REJECTED: "반려",
};

export function BulkSmsFeature() {
  const [channel, setChannel] = useState<Channel>("sms");
  const [subject, setSubject] = useState("");
  const [content, setContent] = useState("");
  const [recipientsRaw, setRecipientsRaw] = useState("");

  const [state, setState] = useState<SendState>("idle");
  const [errorMsg, setErrorMsg] = useState("");
  const [result, setResult] = useState<BulkSmsResult | null>(null);
  const [historyKey, setHistoryKey] = useState(0);

  const [templates, setTemplates] = useState<SmsTemplate[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState("");

  const [pickerOpen, setPickerOpen] = useState(false);

  // 알림톡: 저장된 템플릿(제목 + CoolSMS 템플릿 ID)과 선택한 템플릿의 변수 값.
  const [alimTemplates, setAlimTemplates] = useState<AlimtalkTemplate[]>([]);
  const [alimLoaded, setAlimLoaded] = useState(false);
  const [alimSelectedId, setAlimSelectedId] = useState("");
  const [alimVars, setAlimVars] = useState<Record<string, string>>({});
  // 번호마다 그 교회 이름을 넣을 변수. 교회 소유자에서 고른 번호의 교회 이름을 쓴다.
  const [alimChurchVars, setAlimChurchVars] = useState<Record<string, boolean>>({});
  const [phoneChurch, setPhoneChurch] = useState<Record<string, string>>({});
  const [newAlimTitle, setNewAlimTitle] = useState("");
  const [newAlimTemplateId, setNewAlimTemplateId] = useState("");
  const [alimSaving, setAlimSaving] = useState(false);
  const alimSelected = alimTemplates.find((t) => String(t.id) === alimSelectedId) ?? null;
  const alimSendable = !!alimSelected && alimSelected.status === "APPROVED";

  const recipients = useMemo(() => parseRecipients(recipientsRaw), [recipientsRaw]);
  const contentBytes = useMemo(() => smsByteLength(content), [content]);
  const overByteLimit = contentBytes > SMS_CONTENT_MAX_BYTES;

  // 저장된 템플릿 목록 로드
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await onchurchMaster.listSmsTemplates();
        if (!cancelled) setTemplates(res.items);
      } catch {
        // 템플릿 로드 실패는 발송 기능에 영향 없으므로 조용히 무시
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // 알림톡 탭을 처음 열 때 템플릿 목록을 불러온다(서버가 CoolSMS 에서 본문·검수 상태를 함께 조회).
  useEffect(() => {
    if (channel !== "alimtalk" || alimLoaded) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await onchurchMaster.listAlimtalkTemplates();
        if (!cancelled) setAlimTemplates(res.items);
      } catch (err) {
        if (!cancelled) setErrorMsg(err instanceof ApiError ? err.message : "알림톡 템플릿을 불러오지 못했습니다.");
      } finally {
        if (!cancelled) setAlimLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [channel, alimLoaded]);

  function handleSelectAlimtalk(idStr: string) {
    setAlimSelectedId(idStr);
    setAlimVars({});
    // 이름에 '교회'가 들어간 변수(#{교회명} 등)는 처음부터 선택한 교회 이름으로 채운다.
    const tpl = alimTemplates.find((t) => String(t.id) === idStr);
    setAlimChurchVars(Object.fromEntries((tpl?.variables ?? []).filter((v) => v.includes("교회")).map((v) => [v, true])));
  }

  // 제목 + 템플릿 ID 저장. 서버가 CoolSMS 에 있는 템플릿인지 확인한다.
  async function handleSaveAlimtalkTemplate() {
    setErrorMsg("");
    if (!newAlimTitle.trim() || !newAlimTemplateId.trim()) {
      setErrorMsg("알림톡 템플릿의 제목과 템플릿 ID를 입력해주세요.");
      return;
    }
    setAlimSaving(true);
    try {
      const created = await onchurchMaster.createAlimtalkTemplate({ title: newAlimTitle.trim(), templateId: newAlimTemplateId.trim() });
      setAlimTemplates((prev) => [created, ...prev]);
      setAlimSelectedId(String(created.id));
      setAlimVars({});
      setNewAlimTitle("");
      setNewAlimTemplateId("");
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : "알림톡 템플릿 저장에 실패했습니다.");
    } finally {
      setAlimSaving(false);
    }
  }

  async function handleDeleteAlimtalkTemplate() {
    if (!alimSelected) return;
    if (!confirm(`"${alimSelected.title}" 알림톡 템플릿을 삭제할까요?`)) return;
    try {
      await onchurchMaster.deleteAlimtalkTemplate(alimSelected.id);
      setAlimTemplates((prev) => prev.filter((t) => t.id !== alimSelected.id));
      setAlimSelectedId("");
      setAlimVars({});
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : "알림톡 템플릿 삭제에 실패했습니다.");
    }
  }

  // 선택한 템플릿의 제목·본문을 입력란에 채운다.
  function handleLoadTemplate(idStr: string) {
    setSelectedTemplateId(idStr);
    const tpl = templates.find((t) => String(t.id) === idStr);
    if (!tpl) return;
    setSubject(tpl.subject);
    setContent(tpl.content);
  }

  // 현재 제목·본문을 새 템플릿으로 저장한다.
  async function handleSaveTemplate() {
    if (!subject.trim() || !content.trim()) {
      setErrorMsg("템플릿으로 저장하려면 제목과 본문을 입력해주세요.");
      return;
    }
    if (overByteLimit) {
      setErrorMsg(`본문은 최대 ${SMS_CONTENT_MAX_BYTES}바이트까지 입력할 수 있습니다.`);
      return;
    }
    const name = prompt("템플릿 이름을 입력하세요.");
    if (!name?.trim()) return;
    try {
      const created = await onchurchMaster.createSmsTemplate({ name: name.trim(), subject: subject.trim(), content });
      setTemplates((prev) => [created, ...prev]);
      setSelectedTemplateId(String(created.id));
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : "템플릿 저장에 실패했습니다.");
    }
  }

  // 선택한 템플릿을 삭제한다.
  async function handleDeleteTemplate() {
    const tpl = templates.find((t) => String(t.id) === selectedTemplateId);
    if (!tpl) return;
    if (!confirm(`"${tpl.name}" 템플릿을 삭제할까요?`)) return;
    try {
      await onchurchMaster.deleteSmsTemplate(tpl.id);
      setTemplates((prev) => prev.filter((t) => t.id !== tpl.id));
      setSelectedTemplateId("");
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : "템플릿 삭제에 실패했습니다.");
    }
  }

  // 소유자 선택 모달에서 받은 번호들을 기존 수신자 목록에 합친다(숫자 정규화·중복 제거).
  function handleAddOwners(owners: { phone: string; churchName: string }[]) {
    setRecipientsRaw((prev) => parseRecipients(`${prev}\n${owners.map((o) => o.phone).join("\n")}`).join("\n"));
    setPhoneChurch((prev) => ({ ...prev, ...Object.fromEntries(owners.map((o) => [digitsOf(o.phone), o.churchName])) }));
    setPickerOpen(false);
  }

  async function handleSend() {
    setErrorMsg("");
    setResult(null);
    if (channel === "alimtalk") {
      await handleSendAlimtalk();
      return;
    }
    if (!subject.trim()) {
      setErrorMsg("제목을 입력해주세요.");
      return;
    }
    if (!content.trim()) {
      setErrorMsg("본문을 입력해주세요.");
      return;
    }
    if (overByteLimit) {
      setErrorMsg(`본문은 최대 ${SMS_CONTENT_MAX_BYTES}바이트까지 입력할 수 있습니다.`);
      return;
    }
    if (recipients.length === 0) {
      setErrorMsg("수신자 번호를 1명 이상 입력해주세요.");
      return;
    }
    if (!confirm(`${recipients.length}명에게 문자를 발송합니다. 진행할까요?`)) return;

    setState("sending");
    try {
      const res = await onchurchMaster.sendBulkSms({ subject: subject.trim(), content, recipients });
      setResult(res);
      setState("done");
      setHistoryKey((k) => k + 1); // 발송 후 오른쪽 내역 새로고침
      // 발송 후 입력 초기화
      setSubject("");
      setContent("");
      setRecipientsRaw("");
      setSelectedTemplateId("");
    } catch (err) {
      setState("error");
      setErrorMsg(err instanceof ApiError ? err.message : "발송 중 오류가 발생했습니다.");
    }
  }

  async function handleSendAlimtalk() {
    if (!alimSelected) {
      setErrorMsg("보낼 알림톡 템플릿을 선택해주세요.");
      return;
    }
    if (alimSelected.status !== "APPROVED") {
      setErrorMsg("카카오 검수 승인이 끝난 템플릿만 발송할 수 있습니다.");
      return;
    }
    const churchVars = alimSelected.variables.filter((v) => alimChurchVars[v]);
    const missing = alimSelected.variables.filter((v) => !alimChurchVars[v] && !(alimVars[v] ?? "").trim());
    if (missing.length > 0) {
      setErrorMsg(`변수 값을 입력해주세요: ${missing.join(", ")}`);
      return;
    }
    if (recipients.length === 0) {
      setErrorMsg("수신자 번호를 1명 이상 입력해주세요.");
      return;
    }
    if (churchVars.length > 0) {
      const unknown = recipients.filter((p) => !phoneChurch[p]);
      if (unknown.length > 0) {
        setErrorMsg(
          `교회 이름을 알 수 없는 번호가 있습니다: ${unknown.join(", ")} — '교회 소유자에서 선택'으로 고른 번호만 교회 이름이 들어갑니다.`,
        );
        return;
      }
    }
    const variables = Object.fromEntries(alimSelected.variables.filter((v) => !alimChurchVars[v]).map((v) => [v, alimVars[v].trim()]));
    const recipientVariables =
      churchVars.length > 0
        ? Object.fromEntries(recipients.map((p) => [p, Object.fromEntries(churchVars.map((v) => [v, phoneChurch[p]]))]))
        : undefined;
    if (!confirm(`${recipients.length}명에게 알림톡을 발송합니다. 진행할까요?`)) return;

    setState("sending");
    try {
      const res = await onchurchMaster.sendBulkAlimtalk({ templateId: alimSelected.id, variables, recipientVariables, recipients });
      setResult(res);
      setState("done");
      setHistoryKey((k) => k + 1);
      setAlimVars({});
      setRecipientsRaw("");
      setPhoneChurch({});
    } catch (err) {
      setState("error");
      setErrorMsg(err instanceof ApiError ? err.message : "발송 중 오류가 발생했습니다.");
    }
  }

  // 변수 자리를 입력값(없으면 변수 표기 그대로)으로 채운 미리보기. 교회 이름 변수는 첫 수신자의 교회로 보여 준다.
  const previewChurch = recipients.map((p) => phoneChurch[p]).find(Boolean);
  const alimPreview = alimSelected?.content
    ? alimSelected.variables.reduce(
        (text, v) => text.split(v).join((alimChurchVars[v] ? previewChurch : alimVars[v]?.trim()) || v),
        alimSelected.content,
      )
    : null;

  return (
    <div className="grid grid-cols-1 gap-10 xl:grid-cols-2">
      {/* 왼쪽: 발송 */}
      <div>
        <h2 className="text-xl font-bold text-gray-900">메시지 발송</h2>
        <p className="mt-1 text-sm text-gray-500">문자 또는 카카오 알림톡을 골라 여러 번호에 발송합니다.</p>

        <div className="mt-4 inline-flex rounded-lg border border-gray-300 bg-gray-50 p-1" role="tablist" aria-label="발송 수단">
          {([["sms", "문자"], ["alimtalk", "알림톡"]] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={channel === key}
              onClick={() => {
                setChannel(key);
                setErrorMsg("");
                setResult(null);
              }}
              className={`rounded-md px-4 py-1.5 text-sm font-semibold transition ${
                channel === key ? "bg-gray-900 text-white" : "text-gray-600 hover:text-gray-900"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="mt-6 space-y-6">
        {channel === "sms" ? (
        <>
        <div>
          <label className="block text-sm font-semibold text-gray-700">템플릿</label>
          <p className="mt-1 text-xs text-gray-400">저장된 템플릿을 불러오거나, 현재 제목·본문을 템플릿으로 저장할 수 있습니다.</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <select
              value={selectedTemplateId}
              onChange={(e) => handleLoadTemplate(e.target.value)}
              className="min-w-0 flex-1 rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-gray-900 focus:outline-none"
            >
              <option value="">불러올 템플릿 선택…</option>
              {templates.map((t) => (
                <option key={t.id} value={String(t.id)}>
                  {t.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleSaveTemplate}
              className="shrink-0 rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 transition hover:bg-gray-100"
            >
              템플릿으로 저장
            </button>
            <button
              type="button"
              onClick={handleDeleteTemplate}
              disabled={!selectedTemplateId}
              className="shrink-0 rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-red-600 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              삭제
            </button>
          </div>
        </div>

        <div>
          <label className="block text-sm font-semibold text-gray-700">제목</label>
          <input
            type="text"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            maxLength={40}
            placeholder="문자 제목 (장문 문자 제목)"
            className="mt-2 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-gray-900 focus:outline-none"
          />
        </div>

        <div>
          <label className="flex items-center justify-between text-sm font-semibold text-gray-700">
            <span>본문</span>
            <span className={`text-xs font-normal ${overByteLimit ? "text-red-600" : "text-gray-400"}`}>
              {contentBytes} / {SMS_CONTENT_MAX_BYTES} 바이트
            </span>
          </label>
          <p className="mt-1 text-xs text-gray-400">한글은 2바이트로 계산됩니다. 90바이트 이하는 단문(SMS), 초과 시 장문(LMS)으로 발송됩니다.</p>
          <textarea
            value={content}
            onChange={(e) => setContent(e.target.value)}
            rows={12}
            placeholder="문자 본문을 입력하세요."
            className={`mt-2 w-full rounded-lg border px-3 py-2 text-sm focus:outline-none ${
              overByteLimit ? "border-red-400 focus:border-red-500" : "border-gray-300 focus:border-gray-900"
            }`}
          />
        </div>

        </>
        ) : (
        <>
        <div>
          <label className="block text-sm font-semibold text-gray-700">알림톡 템플릿</label>
          <p className="mt-1 text-xs text-gray-400">CoolSMS에서 카카오 검수 승인을 받은 템플릿만 발송할 수 있습니다.</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <select
              value={alimSelectedId}
              onChange={(e) => handleSelectAlimtalk(e.target.value)}
              className="min-w-0 flex-1 rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-gray-900 focus:outline-none"
            >
              <option value="">{alimLoaded ? (alimTemplates.length ? "보낼 템플릿 선택…" : "저장된 템플릿이 없습니다") : "불러오는 중…"}</option>
              {alimTemplates.map((t) => (
                <option key={t.id} value={String(t.id)}>
                  {t.title}
                  {t.status && t.status !== "APPROVED" ? ` (${ALIMTALK_STATUS_LABEL[t.status] ?? t.status})` : ""}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleDeleteAlimtalkTemplate}
              disabled={!alimSelected}
              className="shrink-0 rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-red-600 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              삭제
            </button>
          </div>

          <div className="mt-3 rounded-lg border border-dashed border-gray-300 p-3">
            <p className="text-xs font-semibold text-gray-600">새 템플릿 저장</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={newAlimTitle}
                onChange={(e) => setNewAlimTitle(e.target.value)}
                maxLength={100}
                placeholder="제목 (예: 입금 확인 1개월)"
                aria-label="알림톡 템플릿 제목"
                className="min-w-0 flex-1 rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-gray-900 focus:outline-none"
              />
              <input
                type="text"
                value={newAlimTemplateId}
                onChange={(e) => setNewAlimTemplateId(e.target.value)}
                maxLength={64}
                placeholder="템플릿 ID (KA01TP…)"
                aria-label="CoolSMS 템플릿 ID"
                spellCheck={false}
                className="min-w-0 flex-1 rounded-lg border border-gray-300 px-3 py-2 font-mono text-sm focus:border-gray-900 focus:outline-none"
              />
              <button
                type="button"
                onClick={handleSaveAlimtalkTemplate}
                disabled={alimSaving}
                className="shrink-0 rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 transition hover:bg-gray-100 disabled:opacity-50"
              >
                {alimSaving ? "확인 중…" : "저장"}
              </button>
            </div>
          </div>
        </div>

        {alimSelected && (
          <div>
            <div className="flex items-center justify-between gap-2">
              <label className="block text-sm font-semibold text-gray-700">미리보기</label>
              <span
                className={`rounded px-2 py-0.5 text-xs font-semibold ${
                  alimSelected.status === "APPROVED" ? "bg-green-100 text-green-800" : "bg-amber-100 text-amber-800"
                }`}
              >
                {alimSelected.status ? (ALIMTALK_STATUS_LABEL[alimSelected.status] ?? alimSelected.status) : "상태 확인 불가"}
              </span>
            </div>
            <p className="mt-1 font-mono text-xs text-gray-400">{alimSelected.templateId}</p>
            {alimPreview ? (
              <pre className="mt-2 whitespace-pre-wrap rounded-lg bg-yellow-50 px-4 py-3 font-sans text-sm text-gray-800">{alimPreview}</pre>
            ) : (
              <p className="mt-2 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">CoolSMS에서 템플릿 내용을 불러오지 못했습니다. 템플릿 ID를 확인해주세요.</p>
            )}
          </div>
        )}

        {alimSelected && alimSelected.variables.length > 0 && (
          <div>
            <label className="block text-sm font-semibold text-gray-700">변수 값</label>
            <p className="mt-1 text-xs text-gray-400">
              직접 입력한 값은 모든 수신자에게 똑같이 들어가고, &lsquo;선택한 교회 이름&rsquo;은 번호마다 그 교회 이름이 들어갑니다.
            </p>
            <div className="mt-2 space-y-2">
              {alimSelected.variables.map((v) => (
                <div key={v} className="flex items-center gap-2">
                  <span className="w-28 shrink-0 font-mono text-xs text-gray-600">{v}</span>
                  <select
                    value={alimChurchVars[v] ? "church" : "input"}
                    onChange={(e) => setAlimChurchVars((prev) => ({ ...prev, [v]: e.target.value === "church" }))}
                    aria-label={`${v} 값 넣는 방법`}
                    className="shrink-0 rounded-lg border border-gray-300 px-2 py-2 text-sm focus:border-gray-900 focus:outline-none"
                  >
                    <option value="input">직접 입력</option>
                    <option value="church">선택한 교회 이름</option>
                  </select>
                  {alimChurchVars[v] ? (
                    <span className="min-w-0 flex-1 truncate rounded-lg bg-gray-50 px-3 py-2 text-sm text-gray-500">
                      {previewChurch ? `예: ${previewChurch}` : "교회 소유자에서 고른 번호마다 그 교회 이름"}
                    </span>
                  ) : (
                    <input
                      type="text"
                      value={alimVars[v] ?? ""}
                      onChange={(e) => setAlimVars((prev) => ({ ...prev, [v]: e.target.value }))}
                      aria-label={`${v} 값`}
                      className="min-w-0 flex-1 rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-gray-900 focus:outline-none"
                    />
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
        </>
        )}

        <div>
          <div className="flex items-center justify-between gap-2">
            <label className="block text-sm font-semibold text-gray-700">
              수신자 번호 <span className="text-gray-400">({recipients.length}명)</span>
            </label>
            <button
              type="button"
              onClick={() => setPickerOpen(true)}
              className="shrink-0 rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-medium text-gray-700 transition hover:bg-gray-100"
            >
              교회 소유자에서 선택
            </button>
          </div>
          <p className="mt-1 text-xs text-gray-400">줄바꿈, 쉼표(,), 세미콜론(;)으로 구분해 붙여넣으세요. 하이픈은 무시되며 중복은 자동 제거됩니다.</p>
          <textarea
            value={recipientsRaw}
            onChange={(e) => setRecipientsRaw(e.target.value)}
            rows={8}
            placeholder={"010-1234-5678\n01098765432, 010 1111 2222"}
            className="mt-2 w-full rounded-lg border border-gray-300 px-3 py-2 font-mono text-sm focus:border-gray-900 focus:outline-none"
          />
        </div>

        {errorMsg && <div className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{errorMsg}</div>}

        {result && (
          <div className="rounded-lg bg-gray-50 px-4 py-3 text-sm text-gray-700">
            <p className="font-semibold">발송 완료</p>
            <p className="mt-1">
              총 {result.total}명 중 성공 {result.sent}명 · 제외 {result.excluded}명 · 실패 {result.failed}명
            </p>
            {result.results.filter((r) => r.status !== "sent").length > 0 && (
              <ul className="mt-2 space-y-0.5 pl-1 text-xs">
                {result.results
                  .filter((r) => r.status !== "sent")
                  .map((r) => (
                    <li key={r.phone} className={r.status === "failed" ? "text-red-600" : "text-amber-700"}>
                      [{r.status === "failed" ? "실패" : "제외"}] {r.phone} — {r.reason}
                    </li>
                  ))}
              </ul>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={handleSend}
          disabled={state === "sending" || (channel === "sms" ? overByteLimit : !alimSendable)}
          className="rounded-lg bg-gray-900 px-6 py-3 text-sm font-semibold text-white transition hover:bg-gray-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {state === "sending" ? "발송 중…" : `${recipients.length}명에게 ${channel === "alimtalk" ? "알림톡" : "문자"} 발송`}
        </button>
        </div>
      </div>

      {/* 오른쪽: 발송 내역 */}
      <div className="border-t border-gray-200 pt-8 xl:border-l xl:border-t-0 xl:pl-10 xl:pt-0">
        <SmsHistoryFeature reloadKey={historyKey} />
      </div>

      {pickerOpen && <OwnerPicker onClose={() => setPickerOpen(false)} onConfirm={handleAddOwners} />}
    </div>
  );
}
