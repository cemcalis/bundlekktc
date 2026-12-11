"use client";

import { Check, FilePlus2, Save, Undo2 } from "lucide-react";
import { useEffect, useState } from "react";
import { adminFetch, useAdminMutation, useAdminQuery } from "../client";
import { fmtDateTime } from "../format";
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
  PageHeader,
  Select,
  Textarea,
  type Tone,
} from "../ui";

interface DigestItem {
  storyShortId: string;
  headline: string;
  line: string;
}
interface Digest {
  id: string;
  date: string;
  edition: "morning" | "evening";
  state: string;
  title: string;
  script: string;
  items: DigestItem[];
  whatsappText: string;
  publishedAt: string | null;
  updatedAt: string;
}

const tone = (s: string): Tone =>
  s === "published" ? "ok" : s === "approved" ? "brand" : s === "withdrawn" ? "bad" : "warn";
const todayKktc = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Nicosia" }).format(new Date());

export function DigestScreen() {
  const L = useL();
  const toast = useToasts();
  const { lang } = useLang();
  const list = useAdminQuery<{ items: Digest[] }>(["digests"], "digests?limit=30");
  const [sel, setSel] = useState<string | null>(null);
  const [date, setDate] = useState(todayKktc());
  const [edition, setEdition] = useState<"morning" | "evening">("morning");
  const build = useAdminMutation(() => adminFetch<Digest>("POST", "digests/build", { date, edition }), {
    invalidate: [["digests"]],
    onDone: (d) => {
      setSel(d.id);
      toast.ok(L("Özet hazırlandı", "Digest built"));
    },
    onFail: (e) => toast.fail(e.message),
  });
  const current = sel ?? list.data?.items[0]?.id ?? null;

  return (
    <>
      <PageHeader
        title={L("Özet", "Digest")}
        subtitle={L(
          "Sabah ve akşam özetlerini düzenleyin, onaylayın ya da geri çekin.",
          "Edit, approve or withdraw the morning and evening digests.",
        )}
        actions={
          <>
            <Input
              type="date"
              aria-label={L("Tarih", "Date")}
              className="w-auto"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
            <Select
              aria-label={L("Baskı", "Edition")}
              className="w-auto"
              value={edition}
              onChange={(e) => setEdition(e.target.value as "morning" | "evening")}
            >
              <option value="morning">{L("Sabah", "Morning")}</option>
              <option value="evening">{L("Akşam", "Evening")}</option>
            </Select>
            <Btn
              variant="primary"
              icon={<FilePlus2 className="size-4" />}
              loading={build.isPending}
              onClick={() => build.mutate(undefined)}
            >
              {L("Hazırla", "Build")}
            </Btn>
          </>
        }
      />
      <Async
        q={list}
        isEmpty={(d) => d.items.length === 0}
        empty={
          <EmptyBox
            title={L("Henüz özet yok", "No digests yet")}
            hint={L("Tarih ve baskı seçip Hazırla'ya basın.", "Pick a date and edition, then press Build.")}
          />
        }
      >
        {(d) => (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-[280px_minmax(0,1fr)]">
            <ul className="flex flex-col gap-2">
              {d.items.map((x) => (
                <li key={x.id}>
                  <button
                    type="button"
                    onClick={() => setSel(x.id)}
                    aria-pressed={current === x.id}
                    className={`flex w-full flex-col gap-1 rounded-md border p-3 text-start text-[0.875rem] ${current === x.id ? "border-brand bg-brand-soft" : "border-border bg-surface hover:bg-bg-sunken"}`}
                  >
                    <span className="flex items-center justify-between gap-2">
                      <strong>
                        {x.date} · {x.edition === "morning" ? L("Sabah", "Morning") : L("Akşam", "Evening")}
                      </strong>
                      <Badge tone={tone(x.state)}>{x.state}</Badge>
                    </span>
                    <span className="truncate text-text-2">{x.title}</span>
                    <span className="text-[0.8125rem] text-text-3">
                      {x.items.length} {L("madde", "items")} · {fmtDateTime(x.updatedAt, lang)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            {current ? <Editor key={current} id={current} /> : null}
          </div>
        )}
      </Async>
    </>
  );
}

function Editor({ id }: { id: string }) {
  const L = useL();
  const toast = useToasts();
  const q = useAdminQuery<Digest>(["digests", id], `digests/${id}`);
  const [draft, setDraft] = useState<Digest | null>(null);
  const [withdraw, setWithdraw] = useState(false);
  useEffect(() => {
    if (q.data) setDraft(q.data);
  }, [q.data]);
  const save = useAdminMutation(
    (d: Digest) =>
      adminFetch("PATCH", `digests/${id}`, {
        title: d.title,
        script: d.script,
        whatsappText: d.whatsappText,
        items: d.items,
      }),
    {
      invalidate: [["digests"]],
      onDone: () => toast.ok(L("Kaydedildi", "Saved")),
      onFail: (e) => toast.fail(e.message),
    },
  );
  const approve = useAdminMutation(() => adminFetch("POST", `digests/${id}/approve`), {
    invalidate: [["digests"], ["health"]],
    onDone: () => toast.ok(L("Onaylandı", "Approved")),
    onFail: (e) => toast.fail(e.message),
  });
  const wd = useAdminMutation((reason: string) => adminFetch("POST", `digests/${id}/withdraw`, { reason }), {
    invalidate: [["digests"], ["health"]],
    onDone: () => {
      toast.ok(L("Geri çekildi", "Withdrawn"));
      setWithdraw(false);
    },
    onFail: (e) => toast.fail(e.message),
  });
  const set = (patch: Partial<Digest>) => setDraft((d) => (d ? { ...d, ...patch } : d));
  const dirty = !!draft && !!q.data && JSON.stringify(draft) !== JSON.stringify(q.data);

  return (
    <Async q={q} rows={6}>
      {(srv) => {
        const d = draft ?? srv;
        return (
          <div className="flex min-w-0 flex-col gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={tone(srv.state)}>{srv.state}</Badge>
              <span className="ms-auto flex flex-wrap gap-2">
                <Btn
                  variant="primary"
                  icon={<Save className="size-4" />}
                  loading={save.isPending}
                  disabled={!dirty}
                  onClick={() => save.mutate(d)}
                >
                  {L("Kaydet", "Save")}
                </Btn>
                {srv.state !== "published" && srv.state !== "approved" ? (
                  <Btn
                    icon={<Check className="size-4" />}
                    loading={approve.isPending}
                    disabled={dirty}
                    onClick={() => approve.mutate(undefined)}
                  >
                    {L("Onayla", "Approve")}
                  </Btn>
                ) : null}
                {srv.state === "published" || srv.state === "approved" ? (
                  <Btn icon={<Undo2 className="size-4" />} onClick={() => setWithdraw(true)}>
                    {L("Geri çek", "Withdraw")}
                  </Btn>
                ) : null}
              </span>
            </div>
            <Card bodyClassName="flex flex-col gap-4">
              <Field label={L("Başlık", "Title")}>
                {(fid) => (
                  <Input
                    id={fid}
                    value={d.title}
                    onChange={(e) => set({ title: e.target.value })}
                    maxLength={200}
                  />
                )}
              </Field>
              <Field label={L("Anlatım metni", "Script")}>
                {(fid) => (
                  <Textarea
                    id={fid}
                    rows={5}
                    value={d.script}
                    onChange={(e) => set({ script: e.target.value })}
                    maxLength={6000}
                  />
                )}
              </Field>
              <Field label={L("WhatsApp metni", "WhatsApp text")} hint={`${d.whatsappText.length}/3000`}>
                {(fid) => (
                  <Textarea
                    id={fid}
                    rows={5}
                    value={d.whatsappText}
                    onChange={(e) => set({ whatsappText: e.target.value })}
                    maxLength={3000}
                  />
                )}
              </Field>
            </Card>
            <Card title={`${L("Maddeler", "Items")} (${d.items.length})`} bodyClassName="flex flex-col gap-3">
              {d.items.length === 0 ? (
                <p className="text-[0.875rem] text-text-2">
                  {L("Bu özette madde yok.", "This digest has no items.")}
                </p>
              ) : null}
              {d.items.map((it, i) => (
                <div
                  // biome-ignore lint/suspicious/noArrayIndexKey: editable list, items have no stable id and may repeat a story
                  key={`${it.storyShortId}-${i}`}
                  className="flex flex-col gap-2 rounded-md border border-border p-3"
                >
                  <div className="flex items-center justify-between gap-2 text-[0.8125rem] text-text-3">
                    <span>
                      {i + 1}. {it.storyShortId}
                    </span>
                    <Btn
                      size="sm"
                      variant="ghost"
                      onClick={() => set({ items: d.items.filter((_, j) => j !== i) })}
                    >
                      {L("Çıkar", "Remove")}
                    </Btn>
                  </div>
                  <Input
                    aria-label={L("Başlık", "Headline")}
                    value={it.headline}
                    onChange={(e) =>
                      set({
                        items: d.items.map((x, j) => (j === i ? { ...x, headline: e.target.value } : x)),
                      })
                    }
                    maxLength={220}
                  />
                  <Textarea
                    aria-label={L("Satır", "Line")}
                    rows={2}
                    value={it.line}
                    onChange={(e) =>
                      set({ items: d.items.map((x, j) => (j === i ? { ...x, line: e.target.value } : x)) })
                    }
                    maxLength={400}
                  />
                </div>
              ))}
            </Card>
            <ConfirmDialog
              open={withdraw}
              onOpenChange={setWithdraw}
              title={L("Özeti geri çek", "Withdraw digest")}
              body={L(
                "Yayındaki özet kaldırılır; geri çekme kamuya açık düzeltme olarak kaydedilebilir.",
                "The digest is taken down; the withdrawal can be logged as a public correction.",
              )}
              confirmLabel={L("Geri çek", "Withdraw")}
              reason={{ required: true }}
              busy={wd.isPending}
              onConfirm={(r) => wd.mutate(r)}
            />
          </div>
        );
      }}
    </Async>
  );
}
