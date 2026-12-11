"use client";

import { X } from "lucide-react";
import { type KeyboardEvent, useId, useState } from "react";
import { cn } from "@/lib/cn";
import { useL } from "../runtime";
import { Badge, inputCls, type Tone } from "../ui";

export type Tier = "breaking" | "important" | "digest";
export type CampaignState =
  | "pending_approval"
  | "scheduled"
  | "sending"
  | "sent"
  | "rejected"
  | "cancelled"
  | "failed";

export interface Audience {
  testOnly?: boolean;
  deviceIds?: string[];
  platforms?: ("ios" | "android" | "web")[];
  locales?: string[];
  regions?: ("kktc" | "tr" | "world")[];
  districts?: string[];
  topics?: string[];
  followSources?: string[];
  followTopics?: string[];
}

export interface CampaignStats {
  eligible: number;
  sent: number;
  inboxOnly: number;
  skipped: { quiet: number; cap: number; duplicate: number; gap: number };
  invalidTokens: number;
  failed: number;
  dryRun: boolean;
  publisherLagMs: number | null;
  detectLagMs: number | null;
}

export interface Campaign {
  id: string;
  kind: "auto" | "manual" | "digest";
  tier: Tier;
  storyId: string | null;
  title: string;
  body: string;
  image: string | null;
  path: string | null;
  url: string | null;
  variants: Record<string, { title: string; body: string }> | null;
  audience: Audience | null;
  state: CampaignState;
  reason: string | null;
  signals: Record<string, unknown> | null;
  createdBy: string;
  createdAt: string;
  scheduledAt: string | null;
  autoSendAt: string | null;
  decidedBy: string | null;
  decidedAt: string | null;
  sentAt: string | null;
  stats: CampaignStats | null;
  delivery: {
    queued: number;
    sent: number;
    failed: number;
    dryRun: number;
    pushed: number;
    opened: number;
    inboxOnly: number;
  };
}

export interface Overview {
  stats: {
    windowHours: number;
    campaigns: number;
    pendingApproval: number;
    scheduled: number;
    sent: number;
    delivered: number;
    opened: number;
    failed: number;
    inboxOnly: number;
    openRate: number | null;
    latency: { detectMedianMs: number | null; detectP90Ms: number | null; publisherMedianMs: number | null };
    invalidTokensPruned: number;
    devices: { total: number; expo: number; webpush: number; tokensInactive: number };
  };
  pause: { paused: boolean; reason: string | null; by: string | null; at: string | null };
  senders: {
    dryRun: boolean;
    pushFlag: boolean;
    expo: boolean;
    webpush: boolean;
    vapid: boolean;
    expoToken: boolean;
  };
  election: boolean;
  testDevices: number;
  queue: Campaign[];
  scheduled: Campaign[];
  recent: Campaign[];
  now: string;
}

export interface Rules {
  autoEnabled: boolean;
  breaking: {
    enabled: boolean;
    minSources: number;
    windowMin: number;
    minWeightSum: number;
    authorityWeight: number;
    minSourcesAuthority: number;
    velocitySources: number;
    velocityWindowMin: number;
    keywords: string[];
    keywordMinSources: number;
    useRankFlag: boolean;
    regions: ("kktc" | "tr" | "world")[];
    maxAgeHours: number;
  };
  important: { enabled: boolean; minSources: number; minHeat: number; maxPerDay: number };
  categories: Record<string, boolean>;
  sources: { deny: string[]; allowOnly: string[] };
  topics: { deny: string[]; allowOnly: string[] };
  limits: { maxPerHour: number; maxPerDay: number; minGapMin: number };
  quietHours: { enabled: boolean; from: string; to: string; breakingBypass: boolean };
  calmRewrite: boolean;
  electionMode: "normal" | "official-only" | "pause-auto";
  approval: { enabled: boolean; autoSendSec: number };
}

export interface Template {
  id: string;
  name: string;
  tier: Tier;
  title: string;
  body: string;
  variants?: Record<string, { title: string; body: string }>;
}

export function useStateLabel() {
  const L = useL();
  return (s: CampaignState): { text: string; tone: Tone } => {
    switch (s) {
      case "pending_approval":
        return { text: L("Onay bekliyor", "Awaiting approval"), tone: "warn" };
      case "scheduled":
        return { text: L("Planlandı", "Scheduled"), tone: "info" };
      case "sending":
        return { text: L("Gönderiliyor", "Sending"), tone: "info" };
      case "sent":
        return { text: L("Gönderildi", "Sent"), tone: "ok" };
      case "rejected":
        return { text: L("Reddedildi", "Rejected"), tone: "bad" };
      case "cancelled":
        return { text: L("İptal", "Cancelled"), tone: "mute" };
      case "failed":
        return { text: L("Hata", "Failed"), tone: "bad" };
    }
  };
}

export function useTierLabel() {
  const L = useL();
  return (t: Tier) =>
    t === "breaking"
      ? L("Son dakika", "Breaking")
      : t === "important"
        ? L("Önemli haber", "Important")
        : L("Günlük özet", "Digest");
}

export function useKindLabel() {
  const L = useL();
  return (k: Campaign["kind"]) =>
    k === "auto" ? L("Otomatik", "Auto") : k === "manual" ? L("Elle", "Manual") : L("Özet", "Digest");
}

export function StateBadge({ state }: { state: CampaignState }) {
  const s = useStateLabel()(state);
  return <Badge tone={s.tone}>{s.text}</Badge>;
}

/** Milliseconds as "42 sn" / "3,5 dk". */
export function fmtLag(ms: number | null | undefined, lang: "tr" | "en"): string {
  if (ms === null || ms === undefined) return "-";
  const s = ms / 1000;
  const f = (n: number) =>
    new Intl.NumberFormat(lang === "en" ? "en-GB" : "tr-TR", { maximumFractionDigits: 1 }).format(n);
  if (s < 90) return `${f(Math.round(s))} ${lang === "en" ? "s" : "sn"}`;
  if (s < 5400) return `${f(s / 60)} ${lang === "en" ? "min" : "dk"}`;
  return `${f(s / 3600)} ${lang === "en" ? "h" : "sa"}`;
}

export function pct(a: number, b: number): string {
  return b > 0 ? `${Math.round((a / b) * 1000) / 10}%` : "-";
}

/** Chip list input: Enter or comma adds, backspace on empty removes the last chip. */
export function TagInput({
  value,
  onChange,
  placeholder,
  label,
  list,
  max = 60,
}: {
  value: string[];
  onChange: (v: string[]) => void;
  placeholder?: string;
  label: string;
  /** datalist suggestions */
  list?: { value: string; label?: string }[];
  max?: number;
}) {
  const id = useId();
  const [text, setText] = useState("");
  const add = (raw: string) => {
    const v = raw.trim();
    if (!v || value.includes(v) || value.length >= max) return;
    onChange([...value, v]);
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      add(text);
      setText("");
    } else if (e.key === "Backspace" && text === "" && value.length > 0) onChange(value.slice(0, -1));
  };
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap gap-1.5">
        {value.map((v) => (
          <span
            key={v}
            className="inline-flex min-h-8 items-center gap-1 rounded-pill bg-bg-sunken ps-3 pe-1 text-[0.875rem] text-text-1"
          >
            {v}
            <button
              type="button"
              aria-label={`${label}: ${v}`}
              onClick={() => onChange(value.filter((x) => x !== v))}
              className="grid size-6 place-items-center rounded-full text-text-3 hover:bg-border hover:text-text-1"
            >
              <X className="size-3.5" aria-hidden />
            </button>
          </span>
        ))}
      </div>
      <input
        aria-label={label}
        list={list ? id : undefined}
        value={text}
        placeholder={placeholder}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={onKey}
        onBlur={() => {
          add(text);
          setText("");
        }}
        className={cn(inputCls, "w-full")}
      />
      {list ? (
        <datalist id={id}>
          {list.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </datalist>
      ) : null}
    </div>
  );
}

/** Row: text on the start side, control on the end side (settings style, big touch target). */
export function SettingRow({
  title,
  hint,
  children,
  stack,
}: {
  title: string;
  hint?: string;
  children: React.ReactNode;
  /** control below the text, full width (long chip lists) */
  stack?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-border py-3 last:border-b-0">
      <div className="min-w-0 flex-1 basis-56">
        <div className="text-[0.9375rem] font-medium text-text-1">{title}</div>
        {hint ? <div className="mt-0.5 text-[12.5px] leading-snug text-text-2">{hint}</div> : null}
      </div>
      <div className={stack ? "w-full" : "shrink-0"}>{children}</div>
    </div>
  );
}

/** Compact number input with unit suffix. */
export function NumField({
  value,
  onChange,
  min,
  max,
  step = 1,
  unit,
  label,
}: {
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  label: string;
}) {
  return (
    <span className="inline-flex items-center gap-2">
      <input
        type="number"
        inputMode="decimal"
        aria-label={label}
        value={Number.isFinite(value) ? value : ""}
        min={min}
        max={max}
        step={step}
        onChange={(e) => {
          const n = Number(e.target.value);
          if (Number.isFinite(n)) onChange(Math.min(max, Math.max(min, n)));
        }}
        className={cn(inputCls, "w-24 text-end tabular-nums")}
      />
      {unit ? <span className="text-[12.5px] text-text-3">{unit}</span> : null}
    </span>
  );
}
