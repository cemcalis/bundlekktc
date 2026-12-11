"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import { EyeOff, GitMerge, Pin, RefreshCw, Search, Star, Undo2 } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { adminFetch, adminGet, qs, useAdminMutation, useAdminQuery } from "../client";
import { fmtRel } from "../format";
import { useL, useLang, useNow, useToasts } from "../runtime";
import {
  Async,
  Badge,
  Btn,
  Card,
  ConfirmDialog,
  EmptyBox,
  ErrorBox,
  Field,
  Input,
  Modal,
  PageHeader,
  Select,
  SkeletonRows,
  Table,
  Td,
  Th,
  Toggle,
  Tr,
  Warn,
} from "../ui";

interface StoryRow {
  id: string;
  shortId: string;
  slug: string;
  category: string;
  originalTitle: string;
  neutralTitle: string | null;
  articleCount: number;
  sourceCount: number;
  lastPublishedAt: string;
  heat: number;
  isBreaking: boolean;
  isFeatured: boolean;
  featuredRank: number | null;
  pinnedUntil: string | null;
  sensitiveClass: string | null;
  electionPolitical: boolean;
  aiBlocked: boolean;
  state: string;
  mergedInto: string | null;
}

const SENSITIVE = [
  "graphic",
  "sexual",
  "minor",
  "self-harm",
  "obituary",
  "crime-private",
  "crime-public",
  "health",
  "security",
  "disaster",
  "election",
  "identity",
];

const stateTone = (s: string) =>
  s === "visible" ? "ok" : s === "hidden" ? "warn" : s === "taken_down" ? "bad" : "mute";

export function Stories() {
  const L = useL();
  const { lang } = useLang();
  const now = useNow();
  const [input, setInput] = useState("");
  const [q, setQ] = useState("");
  const [state, setState] = useState("");
  const [flag, setFlag] = useState("");
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setQ(input.trim()), 300);
    return () => clearTimeout(t);
  }, [input]);

  const list = useInfiniteQuery({
    queryKey: ["admin", "stories", q, state, flag],
    initialPageParam: "",
    queryFn: ({ pageParam }) =>
      adminGet<{ items: StoryRow[]; nextCursor?: string | null }>(
        `stories${qs({ q, state, flag, limit: 40, cursor: pageParam })}`,
      ),
    getNextPageParam: (p) => p.nextCursor || undefined,
  });
  const items = list.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <>
      <PageHeader
        title={L("Haberler", "Stories")}
        subtitle={L(
          "Gizle, sabitle, öne çıkar, nötr başlığı değiştir, birleştir, yapay zekâ metnini engelle ya da geri al.",
          "Hide, pin, feature, override the neutral headline, merge, block or revert AI text.",
        )}
      />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative min-w-[220px] max-w-md flex-1">
          <Search
            className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-text-3"
            aria-hidden
          />
          <Input
            type="search"
            className="ps-9"
            aria-label={L("Haber ara", "Search stories")}
            placeholder={L("Başlık ya da kısa kod ara…", "Search headline or short id…")}
            value={input}
            onChange={(e) => setInput(e.target.value)}
          />
        </div>
        <Select
          aria-label={L("Durum", "State")}
          value={state}
          onChange={(e) => setState(e.target.value)}
          className="w-auto"
        >
          <option value="">{L("Tüm durumlar", "All states")}</option>
          <option value="visible">visible</option>
          <option value="hidden">hidden</option>
          <option value="taken_down">taken_down</option>
          <option value="merged">merged</option>
        </Select>
        <Select
          aria-label={L("İşaret", "Flag")}
          value={flag}
          onChange={(e) => setFlag(e.target.value)}
          className="w-auto"
        >
          <option value="">{L("Tüm işaretler", "All flags")}</option>
          {["pinned", "featured", "breaking", "ai_blocked", "sensitive", "election"].map((f) => (
            <option key={f}>{f}</option>
          ))}
        </Select>
      </div>

      {list.isLoading ? (
        <SkeletonRows rows={8} />
      ) : list.error ? (
        <ErrorBox error={list.error as Error} onRetry={() => void list.refetch()} />
      ) : items.length === 0 ? (
        <EmptyBox
          title={L("Haber bulunamadı", "No stories found")}
          hint={L("Aramayı ya da filtreyi değiştirin.", "Change the search or filters.")}
        />
      ) : (
        <>
          <Table>
            <thead>
              <tr>
                <Th>{L("Haber", "Story")}</Th>
                <Th>{L("Durum", "State")}</Th>
                <Th>{L("İşaretler", "Flags")}</Th>
                <Th>{L("Kaynak", "Sources")}</Th>
                <Th>{L("Son", "Last")}</Th>
              </tr>
            </thead>
            <tbody>
              {items.map((s) => (
                <Tr key={s.id} onClick={() => setOpen(s.shortId)}>
                  <Td className="max-w-[420px]">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setOpen(s.shortId);
                      }}
                      className="line-clamp-2 text-start font-semibold hover:underline"
                    >
                      {s.neutralTitle || s.originalTitle}
                    </button>
                    <div className="text-[0.8125rem] text-text-3">
                      {s.shortId} · {s.category}
                    </div>
                  </Td>
                  <Td>
                    <Badge tone={stateTone(s.state)}>{s.state}</Badge>
                  </Td>
                  <Td>
                    <span className="flex flex-wrap gap-1">
                      {s.isBreaking ? <Badge tone="bad">{L("son dakika", "breaking")}</Badge> : null}
                      {s.isFeatured ? <Badge tone="brand">{L("öne çıkan", "featured")}</Badge> : null}
                      {s.pinnedUntil ? <Badge tone="info">{L("sabit", "pinned")}</Badge> : null}
                      {s.aiBlocked ? <Badge tone="warn">AI {L("engelli", "blocked")}</Badge> : null}
                      {s.sensitiveClass ? <Badge tone="warn">{s.sensitiveClass}</Badge> : null}
                      {s.electionPolitical ? <Badge tone="info">{L("seçim", "election")}</Badge> : null}
                    </span>
                  </Td>
                  <Td className="whitespace-nowrap tabular-nums text-text-2">
                    {s.sourceCount}/{s.articleCount}
                  </Td>
                  <Td className="whitespace-nowrap text-text-2">{fmtRel(s.lastPublishedAt, now, lang)}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>
          {list.hasNextPage ? (
            <div className="mt-4 flex justify-center">
              <Btn loading={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
                {L("Daha fazla", "Load more")}
              </Btn>
            </div>
          ) : null}
        </>
      )}
      {open ? <StoryDrawer refId={open} onClose={() => setOpen(null)} /> : null}
    </>
  );
}

interface StoryDetail {
  story: StoryRow;
  articles: {
    id: string;
    shortId: string;
    sourceName: string;
    title: string;
    url: string;
    state: string;
    role: string;
    publishedAt: string;
  }[];
  aiOutputs: {
    id: string;
    kind: string;
    status: string;
    reviewState: string;
    reportCount: number;
    refusalReason: string | null;
    createdAt: string;
  }[];
  reports: { id: string; reason?: string; createdAt?: string }[];
}

type Action = Record<string, unknown> & { type: string };

function StoryDrawer({ refId, onClose }: { refId: string; onClose: () => void }) {
  const L = useL();
  const toast = useToasts();
  const { lang } = useLang();
  const now = useNow();
  const d = useAdminQuery<StoryDetail>(["stories", "detail", refId], `stories/${refId}`);
  const [headline, setHeadline] = useState<string | null>(null);
  const [pinHours, setPinHours] = useState(24);
  const [mergeInto, setMergeInto] = useState("");
  const [confirm, setConfirm] = useState<null | "hide" | "revert" | "merge">(null);

  const act = useAdminMutation((a: Action) => adminFetch("POST", `stories/${refId}/actions`, a), {
    invalidate: [["stories"], ["health"]],
    onDone: () => toast.ok(L("Uygulandı", "Applied")),
    onFail: (e) => toast.fail(e.message),
  });
  const merge = useAdminMutation(
    (v: { into: string; reason: string }) =>
      adminFetch("POST", `stories/${refId}/merge`, v.reason ? v : { into: v.into }),
    {
      invalidate: [["stories"]],
      onDone: () => {
        toast.ok(L("Birleştirildi", "Merged"));
        setConfirm(null);
        onClose();
      },
      onFail: (e) => toast.fail(e.message),
    },
  );
  const artAct = useAdminMutation(
    (v: { id: string; type: "hide" | "unhide" | "split" }) =>
      adminFetch("POST", `articles/${v.id}/actions`, { type: v.type }),
    {
      invalidate: [["stories"]],
      onDone: () => toast.ok(L("Uygulandı", "Applied")),
      onFail: (e) => toast.fail(e.message),
    },
  );
  const run = (a: Action) => act.mutate(a);
  const busy = act.isPending;

  return (
    <Modal
      wide
      open
      onOpenChange={(o) => !o && onClose()}
      title={d.data ? d.data.story.neutralTitle || d.data.story.originalTitle : refId}
      description={
        d.data ? `${d.data.story.shortId} · ${d.data.story.category} · ${d.data.story.state}` : undefined
      }
      footer={<Btn onClick={onClose}>{L("Kapat", "Close")}</Btn>}
    >
      <Async q={d} rows={6}>
        {({ story: s, articles, aiOutputs }) => {
          const pinned = !!s.pinnedUntil && new Date(s.pinnedUntil).getTime() > now;
          return (
            <div className="flex flex-col gap-5">
              {s.originalTitle !== (s.neutralTitle ?? s.originalTitle) ? (
                <p className="text-[0.875rem] text-text-2">
                  {L("Orijinal başlık", "Original headline")}: {s.originalTitle}
                </p>
              ) : null}
              <div className="flex flex-wrap gap-2">
                {s.state === "hidden" ? (
                  <Btn
                    icon={<Undo2 className="size-4" />}
                    loading={busy}
                    onClick={() => run({ type: "unhide" })}
                  >
                    {L("Göster", "Unhide")}
                  </Btn>
                ) : (
                  <Btn icon={<EyeOff className="size-4" />} onClick={() => setConfirm("hide")}>
                    {L("Gizle", "Hide")}
                  </Btn>
                )}
                {pinned ? (
                  <Btn
                    icon={<Pin className="size-4" />}
                    loading={busy}
                    onClick={() => run({ type: "unpin" })}
                  >
                    {L("Sabitlemeyi kaldır", "Unpin")}
                  </Btn>
                ) : (
                  <span className="inline-flex items-center gap-1.5">
                    <Select
                      aria-label={L("Sabitleme süresi", "Pin duration")}
                      className="w-auto"
                      value={pinHours}
                      onChange={(e) => setPinHours(Number(e.target.value))}
                    >
                      {[3, 6, 24, 72, 168].map((h) => (
                        <option key={h} value={h}>
                          {h} {L("saat", "h")}
                        </option>
                      ))}
                    </Select>
                    <Btn
                      icon={<Pin className="size-4" />}
                      loading={busy}
                      onClick={() => run({ type: "pin", hours: pinHours })}
                    >
                      {L("Sabitle", "Pin")}
                    </Btn>
                  </span>
                )}
                {s.isFeatured ? (
                  <Btn
                    icon={<Star className="size-4" />}
                    loading={busy}
                    onClick={() => run({ type: "unfeature" })}
                  >
                    {L("Öne çıkarmayı kaldır", "Unfeature")}
                  </Btn>
                ) : (
                  <Btn
                    icon={<Star className="size-4" />}
                    loading={busy}
                    onClick={() => run({ type: "feature" })}
                  >
                    {L("Öne çıkar", "Feature")}
                  </Btn>
                )}
                <Btn
                  icon={<RefreshCw className="size-4" />}
                  loading={busy}
                  onClick={() => run({ type: "recompute" })}
                >
                  {L("Yeniden sırala", "Recompute")}
                </Btn>
              </div>

              <Card title={L("Nötr başlık", "Neutral headline")} bodyClassName="flex flex-col gap-3">
                <Field
                  label={L("Başlığı değiştir", "Override headline")}
                  hint={L(
                    "Boş bırakıp kaydetmek geçersiz kılmayı kaldırır. Orijinal başlık her zaman görünür kalır.",
                    "Saving empty clears the override. The original headline always stays reachable.",
                  )}
                >
                  {(id) => (
                    <Input
                      id={id}
                      value={headline ?? s.neutralTitle ?? ""}
                      onChange={(e) => setHeadline(e.target.value)}
                      maxLength={200}
                    />
                  )}
                </Field>
                <div>
                  <Btn
                    variant="primary"
                    loading={busy}
                    disabled={headline === null || (headline.trim().length > 0 && headline.trim().length < 5)}
                    onClick={() =>
                      act.mutate(
                        { type: "headline", headline: headline?.trim() ? headline.trim() : null },
                        { onSuccess: () => setHeadline(null) },
                      )
                    }
                  >
                    {L("Kaydet", "Save")}
                  </Btn>
                </div>
              </Card>

              <Card
                title={L("Yapay zekâ ve hassasiyet", "AI and sensitivity")}
                bodyClassName="flex flex-col gap-3"
              >
                <Row label={L("Yapay zekâ metnini engelle (ai_blocked)", "Block AI text (ai_blocked)")}>
                  <Toggle
                    checked={s.aiBlocked}
                    onChange={(v) => run({ type: "ai_block", blocked: v })}
                    label="ai_blocked"
                    busy={busy}
                  />
                </Row>
                <Row label={L("Seçim / siyasi içerik", "Election / political content")}>
                  <Toggle
                    checked={s.electionPolitical}
                    onChange={(v) => run({ type: "election_political", value: v })}
                    label="election_political"
                    busy={busy}
                  />
                </Row>
                <Row label={L("Hassas sınıf", "Sensitive class")}>
                  <Select
                    aria-label={L("Hassas sınıf", "Sensitive class")}
                    className="w-auto"
                    value={s.sensitiveClass ?? ""}
                    onChange={(e) => run({ type: "sensitive", sensitiveClass: e.target.value || null })}
                    disabled={busy}
                  >
                    <option value="">-</option>
                    {SENSITIVE.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </Select>
                </Row>
                {aiOutputs.length ? (
                  <ul className="flex flex-col gap-1 border-t border-border pt-3 text-[0.8125rem]">
                    {aiOutputs.map((o) => (
                      <li key={o.id} className="flex flex-wrap items-center gap-2">
                        <Badge>{o.kind}</Badge>
                        <Badge tone={o.status === "ai" || o.status === "published" ? "info" : "mute"}>
                          {o.status}
                        </Badge>
                        {o.reportCount ? (
                          <Badge tone="warn">
                            {o.reportCount} {L("bildirim", "reports")}
                          </Badge>
                        ) : null}
                        {o.refusalReason ? <span className="text-text-3">{o.refusalReason}</span> : null}
                        <span className="ms-auto text-text-3">{fmtRel(o.createdAt, now, lang)}</span>
                      </li>
                    ))}
                  </ul>
                ) : null}
                <div>
                  <Btn icon={<Undo2 className="size-4" />} onClick={() => setConfirm("revert")}>
                    {L("Yapay zekâ metnini geri al", "Revert AI text")}
                  </Btn>
                </div>
              </Card>

              <Card title={L("Birleştir", "Merge")} bodyClassName="flex flex-wrap items-end gap-2">
                <Field
                  label={L("Hedef haberin kısa kodu", "Target story short id")}
                  className="min-w-[200px] flex-1"
                >
                  {(id) => (
                    <Input
                      id={id}
                      value={mergeInto}
                      onChange={(e) => setMergeInto(e.target.value)}
                      placeholder="ciyhoc82"
                    />
                  )}
                </Field>
                <Btn
                  icon={<GitMerge className="size-4" />}
                  disabled={mergeInto.trim().length < 6}
                  onClick={() => setConfirm("merge")}
                >
                  {L("Bu haberi hedefe birleştir", "Merge into target")}
                </Btn>
              </Card>

              <Card title={`${L("Makaleler", "Articles")} (${articles.length})`} bodyClassName="p-0">
                <ul className="divide-y divide-border">
                  {articles.map((a) => (
                    <li key={a.id} className="flex flex-wrap items-center gap-2 px-4 py-2 text-[0.875rem]">
                      <div className="min-w-0 flex-1">
                        <div className="line-clamp-2 font-medium">{a.title}</div>
                        <div className="text-[0.8125rem] text-text-3">
                          {a.sourceName} · {a.role} · {fmtRel(a.publishedAt, now, lang)}
                        </div>
                      </div>
                      <Badge tone={stateTone(a.state)}>{a.state}</Badge>
                      <Btn
                        size="sm"
                        loading={artAct.isPending && artAct.variables?.id === a.id}
                        onClick={() =>
                          artAct.mutate({ id: a.id, type: a.state === "hidden" ? "unhide" : "hide" })
                        }
                      >
                        {a.state === "hidden" ? L("Göster", "Unhide") : L("Gizle", "Hide")}
                      </Btn>
                      {articles.length > 1 ? (
                        <Btn
                          size="sm"
                          variant="ghost"
                          onClick={() => artAct.mutate({ id: a.id, type: "split" })}
                        >
                          {L("Ayır", "Split")}
                        </Btn>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </Card>
            </div>
          );
        }}
      </Async>
      <ConfirmDialog
        open={confirm === "hide"}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={L("Haberi gizle", "Hide story")}
        body={L("Sayfa 410 döner ve akıştan kalkar.", "The page answers 410 and it leaves the feeds.")}
        confirmLabel={L("Gizle", "Hide")}
        reason={{}}
        busy={busy}
        onConfirm={(reason) =>
          act.mutate({ type: "hide", ...(reason ? { reason } : {}) }, { onSuccess: () => setConfirm(null) })
        }
      />
      <ConfirmDialog
        open={confirm === "revert"}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={L("Yapay zekâ metnini geri al", "Revert AI text")}
        body={L(
          "Yayındaki yapay zekâ özeti kaldırılır, çıkarımsal metne dönülür.",
          "The published AI text is removed and the extractive text is used.",
        )}
        confirmLabel={L("Geri al", "Revert")}
        reason={{ required: true }}
        busy={busy}
        onConfirm={(reason) =>
          act.mutate({ type: "revert_ai", reason }, { onSuccess: () => setConfirm(null) })
        }
      />
      <ConfirmDialog
        open={confirm === "merge"}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={L("Haberleri birleştir", "Merge stories")}
        body={
          <Warn tone="warn">
            {L(
              `Bu haber ${mergeInto.trim()} ile birleştirilir; eski adres yönlendirilir.`,
              `This story merges into ${mergeInto.trim()}; the old URL redirects.`,
            )}
          </Warn>
        }
        confirmLabel={L("Birleştir", "Merge")}
        reason={{}}
        busy={merge.isPending}
        onConfirm={(reason) => merge.mutate({ into: mergeInto.trim(), reason })}
      />
    </Modal>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <span className="text-[0.9375rem] font-medium">{label}</span>
      {children}
    </div>
  );
}
