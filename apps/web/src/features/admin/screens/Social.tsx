"use client";

import { CalendarDays, Check, Clipboard, Download, List, Plus, Send, XCircle } from "lucide-react";
import { useMemo, useState } from "react";
import { adminFetch, qs, useAdminMutation, useAdminQuery } from "../client";
import { fmtDateTime, fmtDay, fromLocalInput, toLocalInput } from "../format";
import { useL, useLang, useToasts } from "../runtime";
import {
  Async,
  Badge,
  Btn,
  Card,
  ConfirmDialog,
  EmptyBox,
  Field,
  Input,
  Modal,
  PageHeader,
  SegTabs,
  Select,
  Table,
  Td,
  Textarea,
  Th,
  type Tone,
  Tr,
  Warn,
} from "../ui";

export interface Post {
  id: string;
  channel: "instagram" | "facebook" | "whatsapp";
  format: string | null;
  subjectKind: string;
  subjectId: string | null;
  caption: string;
  hashtags: string[];
  state: string;
  blockedReason: string | null;
  scheduledFor: string | null;
  publishedAt: string | null;
  externalId: string | null;
  error: string | null;
  createdAt: string;
}

interface Preview {
  post: Post;
  caption: string;
  hashtags: string[];
  link: string;
  media: { format: string; url: string }[];
  verdict: { ok: boolean; reasons: string[] };
  ai: boolean;
  dryRun: boolean;
}

export const stateTone = (s: string): Tone =>
  ({
    published: "ok",
    dry_run: "info",
    scheduled: "info",
    approved: "brand",
    pending_approval: "warn",
    draft: "mute",
    blocked: "bad",
    failed: "bad",
    cancelled: "mute",
  })[s] as Tone;

const CH: Record<Post["channel"], string> = {
  instagram: "Instagram",
  facebook: "Facebook",
  whatsapp: "WhatsApp",
};
const whenOf = (p: Post) => p.scheduledFor ?? p.publishedAt ?? p.createdAt;

/** Public media URLs are absolute API URLs; the browser reaches them through the same-origin /api rewrite. */
export function mediaSrc(url: string): string {
  try {
    const u = new URL(url);
    return `/api${u.pathname}${u.search}`;
  } catch {
    return url;
  }
}

export function Social() {
  const L = useL();
  const [view, setView] = useState<"queue" | "calendar">("queue");
  const [state, setState] = useState("");
  const [sel, setSel] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const q = useAdminQuery<{ items: Post[] }>(["social", state], `social/posts${qs({ state, limit: 200 })}`, {
    refetchMs: 30_000,
  });
  const first = q.data?.items[0]?.id;
  const dry = useAdminQuery<Preview>(["social", "preview", first ?? ""], `social/posts/${first}/preview`, {
    enabled: !!first,
  });

  return (
    <>
      <PageHeader
        title={L("Sosyal merkez", "Social center")}
        subtitle={L(
          "Gönderiler yayın kapılarından geçer; onay, zamanlama ve manuel yayın buradan yürür.",
          "Posts pass the publishing gates; approval, scheduling and the manual workflow live here.",
        )}
        actions={
          <Btn variant="primary" icon={<Plus className="size-4" />} onClick={() => setAdding(true)}>
            {L("Yeni gönderi", "New post")}
          </Btn>
        }
      />
      {dry.data ? (
        <div className="mb-4">
          {dry.data.dryRun ? (
            <Warn tone="info">
              <strong>{L("Kuru çalıştırma modu.", "Dry-run mode.")}</strong>{" "}
              {L(
                "Yayınlama, platformlara gönderilmez; yalnızca kaydedilir (state: dry_run).",
                "Publishing is not sent to the platforms; it is only recorded (state: dry_run).",
              )}
            </Warn>
          ) : (
            <Warn tone="bad">
              <strong>{L("CANLI yayın açık:", "LIVE publishing is on:")}</strong>{" "}
              {L(
                "Onaylanan gönderiler platformlara gerçekten gider.",
                "Approved posts really go out to the platforms.",
              )}
            </Warn>
          )}
        </div>
      ) : null}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SegTabs
          label={L("Görünüm", "View")}
          value={view}
          onChange={setView}
          options={[
            {
              value: "queue",
              label: (
                <span className="inline-flex items-center gap-1.5">
                  <List className="size-4" />
                  {L("Kuyruk", "Queue")}
                </span>
              ),
            },
            {
              value: "calendar",
              label: (
                <span className="inline-flex items-center gap-1.5">
                  <CalendarDays className="size-4" />
                  {L("Takvim", "Calendar")}
                </span>
              ),
            },
          ]}
        />
        <Select
          aria-label={L("Durum", "State")}
          className="w-auto"
          value={state}
          onChange={(e) => setState(e.target.value)}
        >
          <option value="">{L("Tüm durumlar", "All states")}</option>
          {[
            "pending_approval",
            "approved",
            "scheduled",
            "published",
            "dry_run",
            "blocked",
            "failed",
            "cancelled",
            "draft",
          ].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </Select>
      </div>

      <Async
        q={q}
        isEmpty={(d) => d.items.length === 0}
        empty={
          <EmptyBox
            title={L("Kuyrukta gönderi yok", "No posts in the queue")}
            hint={L(
              "Yeni gönderi oluşturun ya da Uyarılar'dan son dakika gönderin.",
              "Create a post or send a breaking alert from Alerts.",
            )}
          />
        }
      >
        {(d) =>
          view === "queue" ? (
            <Queue items={d.items} onOpen={setSel} />
          ) : (
            <Calendar items={d.items} onOpen={setSel} />
          )
        }
      </Async>
      {sel ? <PostDrawer id={sel} onClose={() => setSel(null)} /> : null}
      <NewPost open={adding} onOpenChange={setAdding} />
    </>
  );
}

function Queue({ items, onOpen }: { items: Post[]; onOpen: (id: string) => void }) {
  const L = useL();
  const { lang } = useLang();
  return (
    <Table>
      <thead>
        <tr>
          <Th>{L("Kanal", "Channel")}</Th>
          <Th>{L("Konu", "Subject")}</Th>
          <Th>{L("Durum", "State")}</Th>
          <Th>{L("Zaman", "When")}</Th>
          <Th>{L("Başlık", "Caption")}</Th>
        </tr>
      </thead>
      <tbody>
        {items.map((p) => (
          <Tr key={p.id} onClick={() => onOpen(p.id)}>
            <Td className="whitespace-nowrap font-semibold">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpen(p.id);
                }}
                className="font-semibold hover:underline"
              >
                {CH[p.channel]}
              </button>
              <div className="text-[0.8125rem] font-normal text-text-3">{p.format}</div>
            </Td>
            <Td className="text-[0.8125rem] text-text-2">
              {p.subjectKind} {p.subjectId}
            </Td>
            <Td>
              <Badge tone={stateTone(p.state)}>{p.state}</Badge>
              {p.blockedReason ? (
                <div className="mt-0.5 max-w-[22ch] truncate text-[0.8125rem] text-breaking">
                  {p.blockedReason}
                </div>
              ) : null}
            </Td>
            <Td className="whitespace-nowrap text-text-2">{fmtDateTime(whenOf(p), lang)}</Td>
            <Td className="max-w-[34ch] truncate text-text-2">{p.caption.split("\n")[1] ?? p.caption}</Td>
          </Tr>
        ))}
      </tbody>
    </Table>
  );
}

function Calendar({ items, onOpen }: { items: Post[]; onOpen: (id: string) => void }) {
  const L = useL();
  const { lang } = useLang();
  const days = useMemo(() => {
    const by = new Map<string, Post[]>();
    for (const p of items) {
      const k = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Nicosia" }).format(new Date(whenOf(p)));
      by.set(k, [...(by.get(k) ?? []), p]);
    }
    return [...by.entries()].sort(([a], [b]) => (a < b ? -1 : 1));
  }, [items]);
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {days.map(([day, posts]) => (
        <Card key={day} title={fmtDay(`${day}T12:00:00Z`, lang)} bodyClassName="flex flex-col gap-2 p-3">
          {posts
            .slice()
            .sort((a, b) => (whenOf(a) < whenOf(b) ? -1 : 1))
            .map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => onOpen(p.id)}
                className="flex flex-col items-start gap-1 rounded-md border border-border bg-bg p-2 text-start text-[0.8125rem] hover:bg-bg-sunken"
              >
                <span className="flex w-full items-center justify-between gap-2">
                  <strong>{CH[p.channel]}</strong>
                  <Badge tone={stateTone(p.state)}>{p.state}</Badge>
                </span>
                <span className="text-text-3">
                  {new Intl.DateTimeFormat(lang === "en" ? "en-GB" : "tr-TR", {
                    timeZone: "Europe/Nicosia",
                    hour: "2-digit",
                    minute: "2-digit",
                  }).format(new Date(whenOf(p)))}
                </span>
                <span className="line-clamp-2 text-text-2">{p.caption.split("\n")[1] ?? p.caption}</span>
              </button>
            ))}
        </Card>
      ))}
      {days.length === 0 ? <EmptyBox title={L("Takvimde gönderi yok", "Nothing on the calendar")} /> : null}
    </div>
  );
}

/** Rough per-platform look so the editor sees how caption + card land. */
function PlatformPreview({ pv }: { pv: Preview }) {
  const ch = pv.post.channel;
  const src = pv.media[0] ? mediaSrc(pv.media[0].url) : null;
  const caption = pv.caption;
  return (
    <div
      className={
        ch === "whatsapp"
          ? "max-w-sm rounded-lg rounded-ss-none bg-success-soft p-2 text-[0.875rem] text-text-1"
          : "max-w-sm overflow-hidden rounded-lg border border-border bg-surface text-[0.875rem]"
      }
    >
      {ch === "instagram" ? (
        <div className="flex items-center gap-2 border-b border-border px-3 py-2 text-[0.8125rem] font-semibold">
          <span className="size-6 rounded-full bg-brand" aria-hidden /> instagram
        </div>
      ) : null}
      {src ? (
        // biome-ignore lint/performance/noImgElement: admin preview of a server-rendered card from the API
        <img
          src={src}
          alt=""
          loading="lazy"
          className={
            ch === "instagram" && pv.post.format === "story"
              ? "aspect-[9/16] w-full object-cover"
              : "w-full object-cover"
          }
        />
      ) : (
        <div className="grid aspect-video place-items-center bg-bg-sunken text-text-3">{ch}</div>
      )}
      <p className="whitespace-pre-wrap p-3 text-[0.8125rem]">{caption}</p>
    </div>
  );
}

function PostDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const L = useL();
  const toast = useToasts();
  const { lang } = useLang();
  const pv = useAdminQuery<Preview>(["social", "post", id], `social/posts/${id}/preview`);
  const [at, setAt] = useState("");
  const [cancel, setCancel] = useState(false);
  const [publish, setPublish] = useState(false);
  const inv = [["social"], ["health"]];
  const approve = useAdminMutation(() => adminFetch("POST", `social/posts/${id}/approve`), {
    invalidate: inv,
    onDone: () => toast.ok(L("Onaylandı", "Approved")),
    onFail: (e) => toast.fail(e.message),
  });
  const schedule = useAdminMutation(
    (iso: string) => adminFetch("POST", `social/posts/${id}/schedule`, { at: iso }),
    {
      invalidate: inv,
      onDone: () => toast.ok(L("Zamanlandı", "Scheduled")),
      onFail: (e) => toast.fail(e.message),
    },
  );
  const doCancel = useAdminMutation(() => adminFetch("POST", `social/posts/${id}/cancel`), {
    invalidate: inv,
    onDone: () => {
      toast.ok(L("İptal edildi", "Cancelled"));
      setCancel(false);
    },
    onFail: (e) => toast.fail(e.message),
  });
  const doPublish = useAdminMutation(() => adminFetch<Post>("POST", `social/posts/${id}/publish`), {
    invalidate: inv,
    onDone: (p) => {
      toast.ok(
        p.state === "dry_run"
          ? L("Kuru çalıştırma kaydedildi", "Dry run recorded")
          : L(`Durum: ${p.state}`, `State: ${p.state}`),
      );
      setPublish(false);
    },
    onFail: (e) => toast.fail(e.message),
  });

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.ok(L("Kopyalandı", "Copied"));
    } catch {
      toast.fail(L("Kopyalanamadı", "Copy failed"));
    }
  };
  const downloadCaption = (p: Preview) => {
    const blob = new Blob([`${p.caption}\n\n${p.link}\n`], { type: "text/plain;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `caption-${p.post.channel}-${p.post.id.slice(-6)}.txt`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <Modal
      wide
      open
      onOpenChange={(o) => !o && onClose()}
      title={
        pv.data
          ? `${CH[pv.data.post.channel]} · ${pv.data.post.subjectKind} ${pv.data.post.subjectId ?? ""}`
          : id
      }
      footer={<Btn onClick={onClose}>{L("Kapat", "Close")}</Btn>}
    >
      <Async q={pv} rows={5}>
        {(p) => {
          const s = p.post.state;
          const canApprove = s === "pending_approval" || s === "draft";
          const live = s === "approved" || s === "scheduled" || s === "pending_approval" || s === "draft";
          return (
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={stateTone(s)}>{s}</Badge>
                {p.dryRun ? (
                  <Badge tone="info">dry-run</Badge>
                ) : (
                  <Badge tone="bad">{L("canlı", "live")}</Badge>
                )}
                {p.ai ? <Badge tone="brand">AI</Badge> : null}
                {p.post.scheduledFor ? (
                  <span className="text-[0.8125rem] text-text-2">
                    {fmtDateTime(p.post.scheduledFor, lang)}
                  </span>
                ) : null}
              </div>
              {!p.verdict.ok ? (
                <Warn tone="bad">
                  <strong>{L("Yayın kapıları engelledi:", "Publishing gates blocked this post:")}</strong>{" "}
                  {p.verdict.reasons.join(", ")}
                </Warn>
              ) : null}
              {p.post.error ? <Warn tone="bad">{p.post.error}</Warn> : null}

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="flex flex-col gap-2">
                  <div className="ada-t-label-sm text-text-3">{L("Önizleme", "Preview")}</div>
                  <PlatformPreview pv={p} />
                </div>
                <div className="flex flex-col gap-3">
                  <div className="ada-t-label-sm text-text-3">{L("Manuel yayın", "Manual workflow")}</div>
                  <p className="text-[0.8125rem] text-text-2">
                    {L(
                      "Platformu elle kullanacaksanız kartı indirin, başlığı kopyalayın.",
                      "If you post by hand, download the card and copy the caption.",
                    )}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {p.media.map((m) => (
                      <a
                        key={m.url}
                        href={mediaSrc(m.url)}
                        download={`card-${m.format}-${p.post.id.slice(-6)}.jpg`}
                        className="inline-flex min-h-8 items-center gap-1.5 rounded-md border border-border-strong bg-surface px-2.5 text-[0.8125rem] font-semibold hover:bg-bg-sunken"
                      >
                        <Download className="size-3.5" aria-hidden />
                        {L("Kartı indir", "Download card")} ({m.format})
                      </a>
                    ))}
                    <Btn
                      size="sm"
                      icon={<Clipboard className="size-3.5" />}
                      onClick={() => void copy(`${p.caption}\n\n${p.link}`)}
                    >
                      {L("Başlığı kopyala", "Copy caption")}
                    </Btn>
                    <Btn
                      size="sm"
                      icon={<Download className="size-3.5" />}
                      onClick={() => downloadCaption(p)}
                    >
                      {L("Başlığı indir (.txt)", "Download caption (.txt)")}
                    </Btn>
                  </div>
                  <div className="rounded-md bg-bg-sunken p-2 text-[0.8125rem] text-text-2">
                    <div className="break-all">{p.link}</div>
                    <div className="mt-1">{p.hashtags.join(" ")}</div>
                  </div>
                </div>
              </div>

              <Card title={L("Eylemler", "Actions")} bodyClassName="flex flex-col gap-3">
                <div className="flex flex-wrap items-end gap-2">
                  {canApprove ? (
                    <Btn
                      variant="primary"
                      icon={<Check className="size-4" />}
                      loading={approve.isPending}
                      disabled={!p.verdict.ok}
                      onClick={() => approve.mutate(undefined)}
                    >
                      {L("Onayla", "Approve")}
                    </Btn>
                  ) : null}
                  {live ? (
                    <>
                      <Field label={L("Zamanla (KKTC saati)", "Schedule (KKTC time)")}>
                        {(fid) => (
                          <Input
                            id={fid}
                            type="datetime-local"
                            value={
                              at ||
                              toLocalInput(
                                p.post.scheduledFor ?? new Date(Date.now() + 3_600_000).toISOString(),
                              )
                            }
                            onChange={(e) => setAt(e.target.value)}
                          />
                        )}
                      </Field>
                      <Btn
                        icon={<CalendarDays className="size-4" />}
                        loading={schedule.isPending}
                        disabled={!p.verdict.ok}
                        onClick={() =>
                          schedule.mutate(
                            fromLocalInput(
                              at ||
                                toLocalInput(
                                  p.post.scheduledFor ?? new Date(Date.now() + 3_600_000).toISOString(),
                                ),
                            ),
                          )
                        }
                      >
                        {L("Zamanla", "Schedule")}
                      </Btn>
                      <Btn
                        icon={<Send className="size-4" />}
                        disabled={!p.verdict.ok}
                        onClick={() => setPublish(true)}
                      >
                        {L("Şimdi yayınla", "Publish now")}
                      </Btn>
                    </>
                  ) : null}
                  {s !== "published" && s !== "dry_run" && s !== "cancelled" ? (
                    <Btn
                      variant="ghost"
                      icon={<XCircle className="size-4" />}
                      onClick={() => setCancel(true)}
                    >
                      {L("İptal", "Cancel")}
                    </Btn>
                  ) : null}
                </div>
              </Card>
              <ConfirmDialog
                open={cancel}
                onOpenChange={setCancel}
                title={L("Gönderiyi iptal et", "Cancel post")}
                confirmLabel={L("İptal et", "Cancel post")}
                busy={doCancel.isPending}
                onConfirm={() => doCancel.mutate(undefined)}
              />
              <ConfirmDialog
                open={publish}
                onOpenChange={setPublish}
                title={L("Şimdi yayınla", "Publish now")}
                body={
                  p.dryRun
                    ? L(
                        "Kuru çalıştırma açık: gönderi platforma gitmez, yalnızca kaydedilir.",
                        "Dry run is on: nothing is sent to the platform, it is only recorded.",
                      )
                    : L(
                        "Gönderi hemen platforma gönderilir ve geri alınamaz.",
                        "The post is sent to the platform immediately and cannot be undone.",
                      )
                }
                confirmLabel={L("Yayınla", "Publish")}
                tone="primary"
                busy={doPublish.isPending}
                onConfirm={() => doPublish.mutate(undefined)}
              />
            </div>
          );
        }}
      </Async>
    </Modal>
  );
}

function NewPost({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const L = useL();
  const toast = useToasts();
  const [channel, setChannel] = useState("instagram");
  const [format, setFormat] = useState("portrait");
  const [kind, setKind] = useState("story");
  const [subject, setSubject] = useState("");
  const [at, setAt] = useState("");
  const [caption, setCaption] = useState("");
  const create = useAdminMutation(
    () =>
      adminFetch<Post>("POST", "social/posts", {
        channel,
        format,
        subjectKind: kind,
        ...(subject.trim() ? { subjectId: subject.trim() } : {}),
        ...(at ? { scheduledFor: fromLocalInput(at) } : {}),
        ...(caption.trim() ? { caption: caption.trim() } : {}),
      }),
    {
      invalidate: [["social"]],
      onDone: (p) => {
        toast.ok(
          p.state === "blocked"
            ? L(`Engellendi: ${p.blockedReason}`, `Blocked: ${p.blockedReason}`)
            : L("Kuyruğa eklendi", "Queued"),
        );
        onOpenChange(false);
        setSubject("");
        setCaption("");
      },
      onFail: (e) => toast.fail(e.message),
    },
  );
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={L("Yeni gönderi", "New post")}
      description={L(
        "Yayın kapıları (lisans, hassasiyet, seçim modu) kuyruğa alınırken uygulanır.",
        "Publishing gates (license, sensitivity, election mode) apply on enqueue.",
      )}
      footer={
        <>
          <Btn variant="ghost" onClick={() => onOpenChange(false)}>
            {L("Vazgeç", "Cancel")}
          </Btn>
          <Btn
            variant="primary"
            loading={create.isPending}
            disabled={kind === "story" && subject.trim().length < 6}
            onClick={() => create.mutate(undefined)}
          >
            {L("Kuyruğa ekle", "Enqueue")}
          </Btn>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label={L("Kanal", "Channel")}>
          {(id) => (
            <Select id={id} value={channel} onChange={(e) => setChannel(e.target.value)}>
              <option value="instagram">Instagram</option>
              <option value="facebook">Facebook</option>
              <option value="whatsapp">WhatsApp</option>
            </Select>
          )}
        </Field>
        <Field label={L("Biçim", "Format")}>
          {(id) => (
            <Select id={id} value={format} onChange={(e) => setFormat(e.target.value)}>
              {["story", "portrait", "square", "og"].map((f) => (
                <option key={f}>{f}</option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={L("Konu türü", "Subject kind")}>
          {(id) => (
            <Select id={id} value={kind} onChange={(e) => setKind(e.target.value)}>
              {["story", "article", "digest", "services", "recap"].map((f) => (
                <option key={f}>{f}</option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={L("Konu kodu (haber kısa kodu)", "Subject id (story short id)")}>
          {(id) => <Input id={id} value={subject} onChange={(e) => setSubject(e.target.value)} />}
        </Field>
        <Field label={L("Zamanla (isteğe bağlı)", "Schedule (optional)")} className="sm:col-span-2">
          {(id) => <Input id={id} type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} />}
        </Field>
        <Field label={L("Başlık (boşsa otomatik)", "Caption (auto when empty)")} className="sm:col-span-2">
          {(id) => (
            <Textarea
              id={id}
              rows={3}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              maxLength={2200}
            />
          )}
        </Field>
      </div>
    </Modal>
  );
}
