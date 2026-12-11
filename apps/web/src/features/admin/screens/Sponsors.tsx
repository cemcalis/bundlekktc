"use client";

import { Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { adminFetch, useAdminMutation, useAdminQuery } from "../client";
import { fromLocalInput, toLocalInput } from "../format";
import { useL, useToasts } from "../runtime";
import {
  Async,
  Badge,
  Btn,
  ConfirmDialog,
  EmptyBox,
  Field,
  Input,
  Modal,
  PageHeader,
  Select,
  Table,
  Td,
  Textarea,
  Th,
  Toggle,
  Tr,
  Warn,
} from "../ui";

interface Sponsor {
  id: string;
  name: string;
  targetUrl: string;
  placement: string;
  label: string;
  creative: { headline: string; body?: string; imagePath?: string };
  startsAt: string | null;
  endsAt: string | null;
  active: boolean;
  live: boolean;
  impressions: number;
  clicks: number;
  ctr: number | null;
}

const PLACEMENTS = ["feed-card", "story-footer", "rehber", "digest"];
const EMPTY = {
  name: "",
  targetUrl: "https://",
  placement: "feed-card",
  headline: "",
  body: "",
  startsAt: "",
  endsAt: "",
};

export function Sponsors() {
  const L = useL();
  const toast = useToasts();
  const q = useAdminQuery<{ items: Sponsor[] }>(["sponsors"], "sponsors");
  const [edit, setEdit] = useState<Sponsor | "new" | null>(null);
  const [del, setDel] = useState<Sponsor | null>(null);
  const [f, setF] = useState(EMPTY);

  const open = (s: Sponsor | "new") => {
    setEdit(s);
    setF(
      s === "new"
        ? EMPTY
        : {
            name: s.name,
            targetUrl: s.targetUrl,
            placement: s.placement,
            headline: s.creative.headline,
            body: s.creative.body ?? "",
            startsAt: s.startsAt ? toLocalInput(s.startsAt) : "",
            endsAt: s.endsAt ? toLocalInput(s.endsAt) : "",
          },
    );
  };
  const save = useAdminMutation(
    () => {
      const body = {
        name: f.name.trim(),
        targetUrl: f.targetUrl.trim(),
        placement: f.placement,
        creative: { headline: f.headline.trim(), ...(f.body.trim() ? { body: f.body.trim() } : {}) },
        startsAt: f.startsAt ? fromLocalInput(f.startsAt) : null,
        endsAt: f.endsAt ? fromLocalInput(f.endsAt) : null,
      };
      return edit === "new" || !edit
        ? adminFetch("POST", "sponsors", body)
        : adminFetch("PATCH", `sponsors/${edit.id}`, body);
    },
    {
      invalidate: [["sponsors"]],
      onDone: () => {
        toast.ok(L("Kaydedildi", "Saved"));
        setEdit(null);
      },
      onFail: (e) => toast.fail(e.message),
    },
  );
  const toggle = useAdminMutation(
    (v: { id: string; active: boolean }) => adminFetch("PATCH", `sponsors/${v.id}`, { active: v.active }),
    {
      invalidate: [["sponsors"]],
      onFail: (e) => toast.fail(e.message),
    },
  );
  const remove = useAdminMutation((id: string) => adminFetch("DELETE", `sponsors/${id}`), {
    invalidate: [["sponsors"]],
    onDone: () => {
      toast.ok(L("Silindi", "Deleted"));
      setDel(null);
    },
    onFail: (e) => toast.fail(e.message),
  });
  const valid =
    f.name.trim().length >= 2 && /^https?:\/\//.test(f.targetUrl) && f.headline.trim().length >= 3;

  return (
    <>
      <PageHeader
        title={L("Sponsorlar", "Sponsors")}
        subtitle={L(
          `Sponsorlu içerik her yerde "Sponsorlu" etiketiyle gösterilir ve editoryal sıralamayı etkilemez.`,
          `Sponsored content always carries the "Sponsorlu" label and never affects editorial ranking.`,
        )}
        actions={
          <Btn variant="primary" icon={<Plus className="size-4" />} onClick={() => open("new")}>
            {L("Sponsor ekle", "Add sponsor")}
          </Btn>
        }
      />
      <Async
        q={q}
        isEmpty={(d) => d.items.length === 0}
        empty={
          <EmptyBox
            title={L("Sponsor yok", "No sponsors")}
            hint={L(
              "Sponsor ekleyin; etkinleştirene kadar yayınlanmaz.",
              "Add one; it is not served until you activate it.",
            )}
          />
        }
      >
        {(d) => (
          <Table>
            <thead>
              <tr>
                <Th>{L("Sponsor", "Sponsor")}</Th>
                <Th>{L("Yerleşim", "Placement")}</Th>
                <Th>{L("Durum", "Status")}</Th>
                <Th className="text-end">{L("Gösterim", "Impressions")}</Th>
                <Th className="text-end">{L("Tıklama", "Clicks")}</Th>
                <Th className="text-end">CTR</Th>
                <Th>{L("Aktif", "Active")}</Th>
                <Th />
              </tr>
            </thead>
            <tbody>
              {d.items.map((s) => (
                <Tr key={s.id}>
                  <Td>
                    <div className="font-semibold">{s.name}</div>
                    <div className="max-w-[30ch] truncate text-[0.8125rem] text-text-3">
                      {s.creative.headline}
                    </div>
                  </Td>
                  <Td>
                    <Badge>{s.placement}</Badge>
                  </Td>
                  <Td>
                    <Badge tone={s.live ? "ok" : s.active ? "warn" : "mute"}>
                      {s.live
                        ? L("yayında", "live")
                        : s.active
                          ? L("zamanlı", "scheduled")
                          : L("kapalı", "off")}
                    </Badge>
                  </Td>
                  <Td className="text-end tabular-nums">{s.impressions}</Td>
                  <Td className="text-end tabular-nums">{s.clicks}</Td>
                  <Td className="text-end tabular-nums">
                    {s.ctr === null ? "-" : `${(s.ctr * 100).toFixed(1)}%`}
                  </Td>
                  <Td>
                    <Toggle
                      checked={s.active}
                      onChange={(v) => toggle.mutate({ id: s.id, active: v })}
                      label={`${L("Aktif", "Active")}: ${s.name}`}
                      busy={toggle.isPending && toggle.variables?.id === s.id}
                    />
                  </Td>
                  <Td className="whitespace-nowrap text-end">
                    <Btn
                      size="sm"
                      variant="ghost"
                      aria-label={L("Düzenle", "Edit")}
                      icon={<Pencil className="size-4" />}
                      onClick={() => open(s)}
                    />
                    <Btn
                      size="sm"
                      variant="ghost"
                      aria-label={L("Sil", "Delete")}
                      icon={<Trash2 className="size-4" />}
                      onClick={() => setDel(s)}
                    />
                  </Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Async>
      <Modal
        open={edit !== null}
        onOpenChange={(o) => !o && setEdit(null)}
        title={edit === "new" ? L("Sponsor ekle", "Add sponsor") : L("Sponsoru düzenle", "Edit sponsor")}
        footer={
          <>
            <Btn variant="ghost" onClick={() => setEdit(null)}>
              {L("Vazgeç", "Cancel")}
            </Btn>
            <Btn
              variant="primary"
              loading={save.isPending}
              disabled={!valid}
              onClick={() => save.mutate(undefined)}
            >
              {L("Kaydet", "Save")}
            </Btn>
          </>
        }
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label={L("Ad", "Name")}>
            {(id) => <Input id={id} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />}
          </Field>
          <Field label={L("Yerleşim", "Placement")}>
            {(id) => (
              <Select id={id} value={f.placement} onChange={(e) => setF({ ...f, placement: e.target.value })}>
                {PLACEMENTS.map((p) => (
                  <option key={p}>{p}</option>
                ))}
              </Select>
            )}
          </Field>
          <Field label={L("Hedef adres", "Target URL")} className="sm:col-span-2">
            {(id) => (
              <Input
                id={id}
                type="url"
                value={f.targetUrl}
                onChange={(e) => setF({ ...f, targetUrl: e.target.value })}
              />
            )}
          </Field>
          <Field label={L("Başlık", "Headline")} className="sm:col-span-2">
            {(id) => (
              <Input
                id={id}
                value={f.headline}
                maxLength={120}
                onChange={(e) => setF({ ...f, headline: e.target.value })}
              />
            )}
          </Field>
          <Field label={L("Metin", "Body")} className="sm:col-span-2">
            {(id) => (
              <Textarea
                id={id}
                rows={2}
                value={f.body}
                maxLength={300}
                onChange={(e) => setF({ ...f, body: e.target.value })}
              />
            )}
          </Field>
          <Field label={L("Başlangıç (KKTC)", "Starts (KKTC)")}>
            {(id) => (
              <Input
                id={id}
                type="datetime-local"
                value={f.startsAt}
                onChange={(e) => setF({ ...f, startsAt: e.target.value })}
              />
            )}
          </Field>
          <Field label={L("Bitiş (KKTC)", "Ends (KKTC)")}>
            {(id) => (
              <Input
                id={id}
                type="datetime-local"
                value={f.endsAt}
                onChange={(e) => setF({ ...f, endsAt: e.target.value })}
              />
            )}
          </Field>
          <div className="sm:col-span-2">
            <Warn tone="info">
              {L(
                `Etiket sabittir: "Sponsorlu". Seçim modunda siyasi sponsorluk yayınlanmaz.`,
                `The label is fixed: "Sponsorlu". Political sponsorship is not served in election mode.`,
              )}
            </Warn>
          </div>
        </div>
      </Modal>
      <ConfirmDialog
        open={!!del}
        onOpenChange={(o) => !o && setDel(null)}
        title={L("Sponsoru sil", "Delete sponsor")}
        body={
          del ? L(`${del.name} kalıcı olarak silinir.`, `${del.name} is deleted permanently.`) : undefined
        }
        confirmLabel={L("Sil", "Delete")}
        busy={remove.isPending}
        onConfirm={() => del && remove.mutate(del.id)}
      />
    </>
  );
}
