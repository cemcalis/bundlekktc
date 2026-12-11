"use client";

import { BellRing, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { adminFetch, qs, useAdminMutation, useAdminQuery } from "../client";
import { useL, useToasts } from "../runtime";
import { Async, Badge, Btn, Card, EmptyBox, Input, PageHeader, Toggle, Warn } from "../ui";
import { stateTone } from "./Social";

interface StoryLite {
  shortId: string;
  originalTitle: string;
  neutralTitle: string | null;
  category: string;
  isBreaking: boolean;
  sourceCount: number;
  state: string;
}
interface AlertReport {
  shortId: string;
  push: {
    ok: boolean;
    reasons: string[];
    dryRun: boolean;
    eligible: number;
    sent: number;
    skipped: number;
  } | null;
  social: { channel: string; postId: string; state: string; blockedReason: string | null }[];
}

const CHANNELS = [
  ["instagram", "Instagram"],
  ["facebook", "Facebook"],
  ["whatsapp", "WhatsApp"],
] as const;

export function Alerts() {
  const L = useL();
  const toast = useToasts();
  const [input, setInput] = useState("");
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<StoryLite | null>(null);
  const [push, setPush] = useState(true);
  const [channels, setChannels] = useState<string[]>([]);
  const [report, setReport] = useState<AlertReport | null>(null);
  useEffect(() => {
    const t = setTimeout(() => setQ(input.trim()), 300);
    return () => clearTimeout(t);
  }, [input]);
  const list = useAdminQuery<{ items: StoryLite[] }>(
    ["stories", "alerts", q],
    `stories${qs({ q, state: "visible", limit: 8, flag: q ? undefined : "breaking" })}`,
  );
  const send = useAdminMutation(
    () => adminFetch<AlertReport>("POST", "alerts", { storyId: picked?.shortId, push, channels }),
    {
      invalidate: [["social"], ["health"]],
      onDone: (r) => {
        setReport(r);
        toast.ok(L("Uyarı işlendi", "Alert processed"));
      },
      onFail: (e) => toast.fail(e.message),
    },
  );
  const title = (s: StoryLite) => s.neutralTitle || s.originalTitle;

  return (
    <>
      <PageHeader
        title={L("Uyarılar", "Alerts")}
        subtitle={L(
          "Son dakika bildirimi ve sosyal gönderi oluşturun. Hukuki kapılar (lisans, hassasiyet, seçim modu) yine uygulanır.",
          "Compose a breaking push and social posts. Legal gates (license, sensitivity, election mode) still apply.",
        )}
      />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card title={L("1. Haber seç", "1. Pick a story")} bodyClassName="flex flex-col gap-3">
          <div className="relative">
            <Search
              className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-text-3"
              aria-hidden
            />
            <Input
              type="search"
              className="ps-9"
              aria-label={L("Haber ara", "Search stories")}
              placeholder={L("Haber ara (boşken son dakikalar)", "Search stories (breaking when empty)")}
              value={input}
              onChange={(e) => setInput(e.target.value)}
            />
          </div>
          <Async
            q={list}
            rows={4}
            isEmpty={(d) => d.items.length === 0}
            empty={<EmptyBox title={L("Haber bulunamadı", "No stories found")} />}
          >
            {(d) => (
              <ul className="flex flex-col gap-1">
                {d.items.map((s) => (
                  <li key={s.shortId}>
                    <button
                      type="button"
                      onClick={() => {
                        setPicked(s);
                        setReport(null);
                      }}
                      aria-pressed={picked?.shortId === s.shortId}
                      className={`flex w-full items-start gap-2 rounded-md border p-2.5 text-start text-[0.875rem] ${picked?.shortId === s.shortId ? "border-brand bg-brand-soft" : "border-border hover:bg-bg-sunken"}`}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="line-clamp-2 font-semibold">{title(s)}</span>
                        <span className="text-[0.8125rem] text-text-3">
                          {s.shortId} · {s.category} · {s.sourceCount} {L("kaynak", "sources")}
                        </span>
                      </span>
                      {s.isBreaking ? <Badge tone="bad">{L("son dakika", "breaking")}</Badge> : null}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Async>
        </Card>

        <Card title={L("2. Dağıt", "2. Distribute")} bodyClassName="flex flex-col gap-4">
          {picked ? (
            <div className="rounded-md bg-bg-sunken p-3 text-[0.875rem]">
              <div className="font-semibold">{title(picked)}</div>
              <div className="text-text-3">{picked.shortId}</div>
            </div>
          ) : (
            <p className="text-[0.875rem] text-text-2">
              {L("Önce soldan bir haber seçin.", "Pick a story on the left first.")}
            </p>
          )}
          <div className="flex items-center justify-between gap-3">
            <span className="text-[0.9375rem] font-medium">
              {L("Anlık bildirim (push)", "Push notification")}
            </span>
            <Toggle checked={push} onChange={setPush} label="push" />
          </div>
          <fieldset className="flex flex-col gap-2">
            <legend className="ada-t-label-sm mb-1 text-text-3">
              {L("Sosyal kanallar", "Social channels")}
            </legend>
            {CHANNELS.map(([k, label]) => (
              <label key={k} className="flex items-center gap-2 text-[0.9375rem]">
                <input
                  type="checkbox"
                  className="size-4 accent-brand"
                  checked={channels.includes(k)}
                  onChange={(e) =>
                    setChannels((c) => (e.target.checked ? [...c, k] : c.filter((x) => x !== k)))
                  }
                />
                {label}
              </label>
            ))}
          </fieldset>
          <Warn tone="info">
            {L(
              "Hassas, seçim siyasi ya da lisansı sosyal paylaşıma izin vermeyen haberler otomatik engellenir; nedeni aşağıda görünür.",
              "Sensitive, election-political or non-social-licensed stories are blocked automatically; the reason shows below.",
            )}
          </Warn>
          <Btn
            variant="primary"
            icon={<BellRing className="size-4" />}
            loading={send.isPending}
            disabled={!picked || (!push && channels.length === 0)}
            onClick={() => send.mutate(undefined)}
          >
            {L("Uyarıyı gönder", "Send alert")}
          </Btn>
          {report ? (
            <div className="flex flex-col gap-2 border-t border-border pt-3 text-[0.875rem]">
              {report.push ? (
                <div className="flex flex-wrap items-center gap-2">
                  <strong>Push:</strong>
                  <Badge tone={report.push.ok ? "ok" : "bad"}>
                    {report.push.ok ? L("uygun", "eligible") : L("engellendi", "blocked")}
                  </Badge>
                  {report.push.dryRun ? <Badge tone="info">dry-run</Badge> : null}
                  <span className="text-text-2">
                    {report.push.sent}/{report.push.eligible} {L("gönderildi", "sent")}
                  </span>
                  {report.push.reasons.length ? (
                    <span className="text-breaking">{report.push.reasons.join(", ")}</span>
                  ) : null}
                </div>
              ) : null}
              {report.social.map((s) => (
                <div key={s.postId} className="flex flex-wrap items-center gap-2">
                  <strong className="capitalize">{s.channel}:</strong>
                  <Badge tone={stateTone(s.state)}>{s.state}</Badge>
                  {s.blockedReason ? <span className="text-breaking">{s.blockedReason}</span> : null}
                </div>
              ))}
            </div>
          ) : null}
        </Card>
      </div>
    </>
  );
}
