"use client";

import { Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { adminFetch, useAdminMutation, useAdminQuery } from "../client";
import { useL, useToasts } from "../runtime";
import { Async, Btn, Card, ConfirmDialog, EmptyBox, Field, Input, Modal, SegTabs, Textarea } from "../ui";
import { type Template, type Tier, useTierLabel } from "./PushShared";

interface Draft {
  id?: string;
  name: string;
  tier: Tier;
  title: string;
  body: string;
  enTitle: string;
  enBody: string;
}
const blank: Draft = { name: "", tier: "important", title: "", body: "", enTitle: "", enBody: "" };

export function PushTemplates({ onUse }: { onUse: (t: Template) => void }) {
  const L = useL();
  const toast = useToasts();
  const tier = useTierLabel();
  const q = useAdminQuery<{ items: Template[] }>(["push", "templates"], "push/templates");
  const [edit, setEdit] = useState<Draft | null>(null);
  const [del, setDel] = useState<Template | null>(null);
  const save = useAdminMutation(
    (d: Draft) => {
      const body = {
        name: d.name.trim(),
        tier: d.tier,
        title: d.title.trim(),
        body: d.body.trim(),
        ...(d.enTitle.trim() && d.enBody.trim()
          ? { variants: { en: { title: d.enTitle.trim(), body: d.enBody.trim() } } }
          : {}),
      };
      return d.id
        ? adminFetch("PUT", `push/templates/${d.id}`, body)
        : adminFetch("POST", "push/templates", body);
    },
    {
      invalidate: [["push", "templates"]],
      onDone: () => {
        toast.ok(L("Kaydedildi", "Saved"));
        setEdit(null);
      },
      onFail: (e) => toast.fail(e.message),
    },
  );
  const remove = useAdminMutation((id: string) => adminFetch("DELETE", `push/templates/${id}`), {
    invalidate: [["push", "templates"]],
    onDone: () => {
      toast.ok(L("Silindi", "Deleted"));
      setDel(null);
    },
    onFail: (e) => toast.fail(e.message),
  });
  return (
    <Card
      title={L("Şablonlar", "Templates")}
      actions={
        <Btn
          variant="primary"
          size="sm"
          icon={<Plus className="size-4" aria-hidden />}
          onClick={() => setEdit(blank)}
        >
          {L("Yeni şablon", "New template")}
        </Btn>
      }
      bodyClassName="p-0"
    >
      <Async
        q={q}
        rows={3}
        isEmpty={(d) => d.items.length === 0}
        empty={
          <div className="p-4">
            <EmptyBox
              title={L("Şablon yok", "No templates")}
              hint={L(
                "Sık gönderdiğiniz duyurular için (elektrik kesintisi, nöbetçi eczane, trafik) şablon oluşturun.",
                "Create templates for notices you send often (power cut, pharmacy, traffic).",
              )}
            />
          </div>
        }
      >
        {(d) => (
          <ul>
            {d.items.map((t) => (
              <li
                key={t.id}
                className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3 last:border-b-0"
              >
                <div className="min-w-0 flex-1 basis-60">
                  <div className="text-[0.9375rem] font-semibold">
                    {t.name} <span className="font-normal text-text-3">· {tier(t.tier)}</span>
                  </div>
                  <div className="truncate text-[0.875rem] text-text-2">
                    {t.title} - {t.body}
                  </div>
                </div>
                <div className="flex gap-1.5">
                  <Btn size="sm" variant="primary" onClick={() => onUse(t)}>
                    {L("Kullan", "Use")}
                  </Btn>
                  <Btn
                    size="sm"
                    variant="ghost"
                    aria-label={L("Düzenle", "Edit")}
                    icon={<Pencil className="size-4" aria-hidden />}
                    onClick={() =>
                      setEdit({
                        id: t.id,
                        name: t.name,
                        tier: t.tier,
                        title: t.title,
                        body: t.body,
                        enTitle: t.variants?.en?.title ?? "",
                        enBody: t.variants?.en?.body ?? "",
                      })
                    }
                  />
                  <Btn
                    size="sm"
                    variant="ghost"
                    aria-label={L("Sil", "Delete")}
                    icon={<Trash2 className="size-4" aria-hidden />}
                    onClick={() => setDel(t)}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </Async>
      {edit ? (
        <Modal
          open
          onOpenChange={(o) => !o && setEdit(null)}
          title={edit.id ? L("Şablonu düzenle", "Edit template") : L("Yeni şablon", "New template")}
          footer={
            <>
              <Btn variant="ghost" onClick={() => setEdit(null)}>
                {L("Vazgeç", "Cancel")}
              </Btn>
              <Btn
                variant="primary"
                loading={save.isPending}
                disabled={!edit.name.trim() || !edit.title.trim() || !edit.body.trim()}
                onClick={() => save.mutate(edit)}
              >
                {L("Kaydet", "Save")}
              </Btn>
            </>
          }
        >
          <div className="flex flex-col gap-3">
            <Field label={L("Şablon adı", "Template name")}>
              {(id) => (
                <Input
                  id={id}
                  value={edit.name}
                  maxLength={60}
                  onChange={(e) => setEdit({ ...edit, name: e.target.value })}
                />
              )}
            </Field>
            <SegTabs
              label={L("Önem", "Priority")}
              value={edit.tier}
              onChange={(v) => setEdit({ ...edit, tier: v })}
              options={[
                { value: "breaking", label: L("Son dakika", "Breaking") },
                { value: "important", label: L("Önemli", "Important") },
                { value: "digest", label: L("Özet", "Digest") },
              ]}
            />
            <Field label={L("Başlık", "Title")}>
              {(id) => (
                <Input
                  id={id}
                  value={edit.title}
                  maxLength={80}
                  onChange={(e) => setEdit({ ...edit, title: e.target.value })}
                />
              )}
            </Field>
            <Field label={L("Metin", "Text")}>
              {(id) => (
                <Textarea
                  id={id}
                  rows={3}
                  value={edit.body}
                  maxLength={240}
                  onChange={(e) => setEdit({ ...edit, body: e.target.value })}
                />
              )}
            </Field>
            <Field label="Title (EN)">
              {(id) => (
                <Input
                  id={id}
                  value={edit.enTitle}
                  maxLength={80}
                  onChange={(e) => setEdit({ ...edit, enTitle: e.target.value })}
                />
              )}
            </Field>
            <Field label="Text (EN)">
              {(id) => (
                <Textarea
                  id={id}
                  rows={2}
                  value={edit.enBody}
                  maxLength={240}
                  onChange={(e) => setEdit({ ...edit, enBody: e.target.value })}
                />
              )}
            </Field>
          </div>
        </Modal>
      ) : null}
      <ConfirmDialog
        open={!!del}
        onOpenChange={(o) => !o && setDel(null)}
        title={L("Şablon silinsin mi?", "Delete this template?")}
        body={del?.name}
        confirmLabel={L("Sil", "Delete")}
        busy={remove.isPending}
        onConfirm={() => del && remove.mutate(del.id)}
      />
    </Card>
  );
}
