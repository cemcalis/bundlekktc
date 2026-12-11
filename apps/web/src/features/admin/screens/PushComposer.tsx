"use client";

import { DISTRICTS } from "@ada/shared";
import { Calendar, FlaskConical, Save, Search, Send, Smartphone, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { adminFetch, qs, useAdminMutation, useAdminQuery } from "../client";
import { fromLocalInput, toLocalInput } from "../format";
import { useL, useNow, useToasts } from "../runtime";
import {
  Async,
  Badge,
  Btn,
  Card,
  ConfirmDialog,
  EmptyBox,
  Field,
  Input,
  Mono,
  SegTabs,
  Select,
  Textarea,
  Toggle,
  Warn,
} from "../ui";
import { PushPreview } from "./PushPreview";
import { type Audience, type Campaign, TagInput, type Template, type Tier } from "./PushShared";

interface StoryLite {
  shortId: string;
  originalTitle: string;
  neutralTitle: string | null;
  category: string;
  isBreaking: boolean;
  sourceCount: number;
}
interface Estimate {
  devices: number;
  pushable: number;
  inboxOnly: number;
  platforms: Record<string, number>;
}
interface TestDevice {
  deviceId: string;
  label: string;
  createdAt: string;
  platform: string;
  locale: string;
  tokens: number;
}

type LinkMode = "none" | "story" | "url";
const PLATFORMS = ["ios", "android", "web"] as const;

export function PushComposer({
  prefill,
}: {
  prefill?: { title: string; body: string; tier: Tier; storyShortId?: string } | null;
}) {
  const L = useL();
  const toast = useToasts();
  const [tier, setTier] = useState<Tier>("important");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [enTitle, setEnTitle] = useState("");
  const [enBody, setEnBody] = useState("");
  const [image, setImage] = useState("");
  const [linkMode, setLinkMode] = useState<LinkMode>("story");
  const [url, setUrl] = useState("");
  const [story, setStory] = useState<StoryLite | null>(null);
  const [aud, setAud] = useState<Audience>({});
  const [when, setWhen] = useState<"now" | "later">("now");
  const [at, setAt] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [tplName, setTplName] = useState("");

  useEffect(() => {
    if (!prefill) return;
    setTitle(prefill.title);
    setBody(prefill.body);
    setTier(prefill.tier);
  }, [prefill]);

  const payload = useMemo(
    () => ({
      tier,
      title: title.trim(),
      body: body.trim(),
      ...(enTitle.trim() && enBody.trim()
        ? {
            variants: {
              tr: { title: title.trim(), body: body.trim() },
              en: { title: enTitle.trim(), body: enBody.trim() },
            },
          }
        : {}),
      ...(image.trim() ? { image: image.trim() } : {}),
      ...(linkMode === "story" && story ? { story: story.shortId } : {}),
      ...(linkMode === "url" && url.trim() ? { url: url.trim() } : {}),
      audience: aud,
      ...(when === "later" && at ? { sendAt: fromLocalInput(at) } : {}),
    }),
    [tier, title, body, enTitle, enBody, image, linkMode, story, url, aud, when, at],
  );

  const est = useAdminMutation(
    () => adminFetch<Estimate>("POST", "push/audience/estimate", { tier, audience: aud }),
    {},
  );
  const audKey = JSON.stringify([tier, aud]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-estimate whenever the segment changes
  useEffect(() => {
    const t = setTimeout(() => est.mutate(undefined), 250);
    return () => clearTimeout(t);
  }, [audKey]);

  const send = useAdminMutation(() => adminFetch<Campaign>("POST", "push/campaigns", payload), {
    invalidate: [["push"]],
    onDone: (c) => {
      toast.ok(c.state === "scheduled" ? L("Planlandı", "Scheduled") : L("Gönderildi", "Sent"));
      setConfirm(false);
      setTitle("");
      setBody("");
      setEnTitle("");
      setEnBody("");
    },
    onFail: (e) => {
      setConfirm(false);
      toast.fail(e.message);
    },
  });
  const test = useAdminMutation(
    () =>
      adminFetch<{ devices: number }>("POST", "push/test", {
        title: title.trim(),
        body: body.trim(),
        tier,
        ...(linkMode === "story" && story ? { story: story.shortId } : {}),
        ...(linkMode === "url" && url.trim() ? { url: url.trim() } : {}),
      }),
    {
      invalidate: [["push"]],
      onDone: (r) =>
        toast.ok(L(`Test ${r.devices} cihaza gönderildi`, `Test sent to ${r.devices} device(s)`)),
      onFail: (e) => toast.fail(e.message),
    },
  );

  const valid =
    title.trim().length > 0 &&
    body.trim().length > 0 &&
    !(linkMode === "story" && !story) &&
    (when === "now" || !!at);
  const set = <K extends keyof Audience>(k: K, v: Audience[K]) =>
    setAud((a) => {
      const n = { ...a };
      if (v === undefined || (Array.isArray(v) && v.length === 0)) delete n[k];
      else n[k] = v;
      return n;
    });
  const toggleIn = <T extends string>(arr: T[] | undefined, v: T): T[] =>
    arr?.includes(v) ? arr.filter((x) => x !== v) : [...(arr ?? []), v];
  const segmentEmpty = Object.keys(aud).length === 0;

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
      <div className="flex min-w-0 flex-col gap-5">
        <Card title={L("1. Mesaj", "1. Message")} bodyClassName="flex flex-col gap-4">
          <TemplatePicker
            onPick={(t) => {
              setTier(t.tier);
              setTitle(t.title);
              setBody(t.body);
              setEnTitle(t.variants?.en?.title ?? "");
              setEnBody(t.variants?.en?.body ?? "");
            }}
          />
          <Field label={L("Önem derecesi", "Priority")}>
            {() => (
              <SegTabs
                label={L("Önem derecesi", "Priority")}
                value={tier}
                onChange={setTier}
                options={[
                  { value: "breaking", label: L("Son dakika", "Breaking") },
                  { value: "important", label: L("Önemli haber", "Important") },
                  { value: "digest", label: L("Özet / duyuru", "Digest / notice") },
                ]}
              />
            )}
          </Field>
          <Field
            label={L("Başlık", "Title")}
            hint={`${title.length}/80 · ${L("Kısa ve sakin yazın; ünlem ve büyük harf kullanmayın.", "Short and calm: no shouting or exclamation marks.")}`}
          >
            {(id) => (
              <Input id={id} value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} />
            )}
          </Field>
          <Field label={L("Metin", "Text")} hint={`${body.length}/240`}>
            {(id) => (
              <Textarea
                id={id}
                rows={3}
                value={body}
                maxLength={240}
                onChange={(e) => setBody(e.target.value)}
              />
            )}
          </Field>
          <details className="rounded-md border border-border p-3">
            <summary className="cursor-pointer text-[13.5px] font-semibold text-text-1">
              {L("İngilizce sürüm (isteğe bağlı)", "English version (optional)")}
            </summary>
            <div className="mt-3 flex flex-col gap-3">
              <Field label="Title (EN)">
                {(id) => (
                  <Input
                    id={id}
                    value={enTitle}
                    maxLength={80}
                    onChange={(e) => setEnTitle(e.target.value)}
                  />
                )}
              </Field>
              <Field label="Text (EN)">
                {(id) => (
                  <Textarea
                    id={id}
                    rows={2}
                    value={enBody}
                    maxLength={240}
                    onChange={(e) => setEnBody(e.target.value)}
                  />
                )}
              </Field>
              <p className="text-[0.8125rem] text-text-3">
                {L(
                  "İngilizce cihazlar bu metni, diğerleri Türkçeyi alır.",
                  "English devices get this text, everyone else gets Turkish.",
                )}
              </p>
            </div>
          </details>
          <Field label={L("Görsel bağlantısı (https, isteğe bağlı)", "Image URL (https, optional)")}>
            {(id) => (
              <Input
                id={id}
                type="url"
                inputMode="url"
                value={image}
                placeholder="https://"
                onChange={(e) => setImage(e.target.value)}
              />
            )}
          </Field>
        </Card>

        <Card
          title={L("2. Tıklayınca açılacak yer", "2. Where a tap leads")}
          bodyClassName="flex flex-col gap-3"
        >
          <SegTabs
            label={L("Bağlantı türü", "Link type")}
            value={linkMode}
            onChange={setLinkMode}
            options={[
              { value: "story", label: L("Haber sayfamız", "Our story page") },
              { value: "url", label: L("Özel bağlantı", "Custom link") },
              { value: "none", label: L("Yok (uygulamayı aç)", "None (open the app)") },
            ]}
          />
          {linkMode === "story" ? <StoryPicker picked={story} onPick={setStory} /> : null}
          {linkMode === "url" ? (
            <Field
              label={L("https bağlantısı", "https link")}
              hint={L(
                "Mümkünse kendi haber sayfamıza yönlendirin; kullanıcı uygulamada kalır.",
                "Prefer our own story page: it keeps the reader in the app.",
              )}
            >
              {(id) => (
                <Input
                  id={id}
                  type="url"
                  inputMode="url"
                  value={url}
                  placeholder="https://"
                  onChange={(e) => setUrl(e.target.value)}
                />
              )}
            </Field>
          ) : null}
        </Card>

        <Card title={L("3. Kimlere", "3. Audience")} bodyClassName="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-3 rounded-md bg-bg-sunken p-3">
            <div>
              <div className="text-[0.9375rem] font-medium">
                {L("Yalnızca test cihazları", "Test devices only")}
              </div>
              <div className="text-[12.5px] text-text-2">
                {L(
                  "Diğer seçimleri yok sayar; sessiz saat ve limit uygulanmaz.",
                  "Ignores everything else; quiet hours and caps do not apply.",
                )}
              </div>
            </div>
            <Toggle
              checked={!!aud.testOnly}
              onChange={(v) => setAud(v ? { testOnly: true } : {})}
              label={L("Yalnızca test cihazları", "Test devices only")}
            />
          </div>
          {!aud.testOnly ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <fieldset className="flex flex-col gap-2">
                <legend className="ada-t-label-sm mb-1 text-text-3">{L("Platform", "Platform")}</legend>
                <div className="flex flex-wrap gap-2">
                  {PLATFORMS.map((p) => (
                    <label
                      key={p}
                      className="inline-flex min-h-10 items-center gap-2 rounded-md border border-border px-3 text-[0.9375rem]"
                    >
                      <input
                        type="checkbox"
                        className="size-4 accent-brand"
                        checked={aud.platforms?.includes(p) ?? false}
                        onChange={() => set("platforms", toggleIn(aud.platforms, p))}
                      />
                      {p === "ios" ? "iPhone / iPad" : p === "android" ? "Android" : "Web"}
                    </label>
                  ))}
                </div>
              </fieldset>
              <Field label={L("Dil", "Language")}>
                {(id) => (
                  <Select
                    id={id}
                    value={aud.locales?.[0] ?? ""}
                    onChange={(e) => set("locales", e.target.value ? [e.target.value] : undefined)}
                  >
                    <option value="">{L("Tümü", "All")}</option>
                    <option value="tr">Türkçe</option>
                    <option value="en">English</option>
                  </Select>
                )}
              </Field>
              <Field label={L("İlçe", "District")}>
                {(id) => (
                  <Select
                    id={id}
                    value={aud.districts?.[0] ?? ""}
                    onChange={(e) => set("districts", e.target.value ? [e.target.value] : undefined)}
                  >
                    <option value="">{L("Tüm ilçeler", "All districts")}</option>
                    {DISTRICTS.filter((d) => d.kind === "district").map((d) => (
                      <option key={d.id} value={d.id}>
                        {L(d.tr, d.en)}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              <Field label={L("Bölge", "Region")}>
                {(id) => (
                  <Select
                    id={id}
                    value={aud.regions?.[0] ?? ""}
                    onChange={(e) =>
                      set("regions", e.target.value ? [e.target.value as "kktc" | "tr" | "world"] : undefined)
                    }
                  >
                    <option value="">{L("Tümü", "All")}</option>
                    <option value="kktc">KKTC</option>
                    <option value="tr">{L("Türkiye", "Turkey")}</option>
                    <option value="world">{L("Dünya", "World")}</option>
                  </Select>
                )}
              </Field>
              <Field
                label={L("Konu seçenler (konu kodu)", "Picked these topics (slug)")}
                className="md:col-span-1"
              >
                {() => (
                  <TagInput
                    label={L("Konu", "Topic")}
                    value={aud.topics ?? []}
                    onChange={(v) => set("topics", v)}
                    placeholder="ekonomi, hava-durumu"
                  />
                )}
              </Field>
              <Field label={L("Şu kaynağı takip edenler (kaynak kodu)", "Following these sources (id)")}>
                {() => (
                  <TagInput
                    label={L("Kaynak", "Source")}
                    value={aud.followSources ?? []}
                    onChange={(v) => set("followSources", v)}
                    placeholder="kibris-postasi"
                  />
                )}
              </Field>
              <Field label={L("Şu konuyu takip edenler", "Following these topics")} className="md:col-span-2">
                {() => (
                  <TagInput
                    label={L("Takip edilen konu", "Followed topic")}
                    value={aud.followTopics ?? []}
                    onChange={(v) => set("followTopics", v)}
                    placeholder="ekonomi"
                  />
                )}
              </Field>
            </div>
          ) : null}
          <div className="rounded-md border border-border p-3 text-[13.5px]" aria-live="polite">
            {est.data ? (
              <>
                <strong className="tabular-nums">{est.data.devices}</strong> {L("cihaz", "devices")} ·{" "}
                <span className="tabular-nums">{est.data.pushable}</span>{" "}
                {L("anlık bildirim alır", "get the push")} ·{" "}
                <span className="tabular-nums">{est.data.inboxOnly}</span>{" "}
                {L("yalnız uygulama içi kutu", "inbox only")}
                {segmentEmpty && tier !== "digest" ? (
                  <span className="text-text-2">
                    {" "}
                    · {L("Herkes (bu önem derecesini açmış olanlar)", "Everyone who allows this priority")}
                  </span>
                ) : null}
              </>
            ) : (
              <span className="text-text-3">{L("Hesaplanıyor…", "Estimating…")}</span>
            )}
          </div>
        </Card>

        <Card title={L("4. Zaman", "4. Timing")} bodyClassName="flex flex-col gap-3">
          <SegTabs
            label={L("Zaman", "Timing")}
            value={when}
            onChange={setWhen}
            options={[
              { value: "now", label: L("Hemen gönder", "Send now") },
              { value: "later", label: L("Planla", "Schedule") },
            ]}
          />
          {when === "later" ? (
            <Field label={L("Gönderim zamanı (KKTC saati)", "Send time (Nicosia time)")}>
              {(id) => (
                <Input
                  id={id}
                  type="datetime-local"
                  className="w-auto"
                  value={at}
                  onChange={(e) => setAt(e.target.value)}
                  min={toLocalInput(new Date().toISOString())}
                />
              )}
            </Field>
          ) : null}
          <Warn tone="info">
            {L(
              "Kullanıcının kendi sessiz saatleri ve günlük sınırı her zaman geçerlidir; bastırılan bildirimler uygulama içi kutuya düşer, kaybolmaz.",
              "Each user's own quiet hours and daily cap always apply; held-back pushes land in the in-app inbox, nothing is lost.",
            )}
          </Warn>
          <div className="flex flex-wrap items-center gap-2">
            <Btn
              variant="primary"
              size="md"
              icon={
                when === "now" ? (
                  <Send className="size-4" aria-hidden />
                ) : (
                  <Calendar className="size-4" aria-hidden />
                )
              }
              disabled={!valid}
              onClick={() => setConfirm(true)}
            >
              {when === "now" ? L("Gönder…", "Send…") : L("Planla…", "Schedule…")}
            </Btn>
            <Btn
              variant="secondary"
              icon={<FlaskConical className="size-4" aria-hidden />}
              disabled={!title.trim() || !body.trim()}
              loading={test.isPending}
              onClick={() => test.mutate(undefined)}
            >
              {L("Test cihazıma gönder", "Send test to me")}
            </Btn>
            <span className="flex items-center gap-2">
              <Input
                aria-label={L("Şablon adı", "Template name")}
                className="w-40"
                placeholder={L("Şablon adı", "Template name")}
                value={tplName}
                onChange={(e) => setTplName(e.target.value)}
              />
              <SaveTemplate
                name={tplName}
                tier={tier}
                title={title}
                body={body}
                en={{ title: enTitle, body: enBody }}
                onSaved={() => setTplName("")}
              />
            </span>
          </div>
        </Card>
      </div>

      <div className="flex min-w-0 flex-col gap-5 xl:sticky xl:top-4 xl:self-start">
        <Card title={L("Önizleme", "Preview")}>
          <PushPreview
            variants={{
              tr: {
                title: title || L("Başlık", "Title"),
                body: body || L("Bildirim metni burada görünür.", "The notification text shows here."),
                image: image || null,
              },
              en: enTitle ? { title: enTitle, body: enBody, image: image || null } : undefined,
            }}
          />
        </Card>
        <TestDevices />
      </div>

      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        tone={tier === "breaking" ? "danger" : "primary"}
        title={
          when === "now"
            ? L("Bildirim şimdi gönderilsin mi?", "Send this push now?")
            : L("Bildirim planlansın mı?", "Schedule this push?")
        }
        body={
          <>
            <strong>{title}</strong>
            <br />
            {body}
            <br />
            <span className="text-text-2">
              {est.data
                ? L(
                    `Yaklaşık ${est.data.devices} cihaz. Geri alınamaz.`,
                    `About ${est.data.devices} devices. This cannot be undone.`,
                  )
                : ""}
            </span>
          </>
        }
        confirmLabel={when === "now" ? L("Gönder", "Send") : L("Planla", "Schedule")}
        busy={send.isPending}
        onConfirm={() => send.mutate(undefined)}
      />
    </div>
  );
}

function StoryPicker({
  picked,
  onPick,
}: {
  picked: StoryLite | null;
  onPick: (s: StoryLite | null) => void;
}) {
  const L = useL();
  const [input, setInput] = useState("");
  const [q, setQ] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setQ(input.trim()), 300);
    return () => clearTimeout(t);
  }, [input]);
  const list = useAdminQuery<{ items: StoryLite[] }>(
    ["stories", "push", q],
    `stories${qs({ q, state: "visible", limit: 6, flag: q ? undefined : "breaking" })}`,
  );
  return (
    <div className="flex flex-col gap-2">
      {picked ? (
        <div className="flex items-center justify-between gap-3 rounded-md border border-brand bg-brand-soft p-3 text-[13.5px]">
          <span className="min-w-0">
            <span className="line-clamp-2 font-semibold">{picked.neutralTitle || picked.originalTitle}</span>
            <Mono>{picked.shortId}</Mono>
          </span>
          <Btn size="sm" variant="ghost" onClick={() => onPick(null)}>
            {L("Değiştir", "Change")}
          </Btn>
        </div>
      ) : (
        <>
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
            rows={3}
            isEmpty={(d) => d.items.length === 0}
            empty={<EmptyBox title={L("Haber bulunamadı", "No stories found")} />}
          >
            {(d) => (
              <ul className="flex flex-col gap-1">
                {d.items.map((s) => (
                  <li key={s.shortId}>
                    <button
                      type="button"
                      onClick={() => onPick(s)}
                      className="flex min-h-12 w-full items-start gap-2 rounded-md border border-border p-2.5 text-start text-[0.875rem] hover:bg-bg-sunken"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="line-clamp-2 font-semibold">
                          {s.neutralTitle || s.originalTitle}
                        </span>
                        <span className="text-[0.8125rem] text-text-3">
                          {s.category} · {s.sourceCount} {L("kaynak", "sources")}
                        </span>
                      </span>
                      {s.isBreaking ? <Badge tone="bad">{L("son dakika", "breaking")}</Badge> : null}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Async>
        </>
      )}
    </div>
  );
}

function TemplatePicker({ onPick }: { onPick: (t: Template) => void }) {
  const L = useL();
  const q = useAdminQuery<{ items: Template[] }>(["push", "templates"], "push/templates");
  const items = q.data?.items ?? [];
  if (items.length === 0) return null;
  return (
    <Field label={L("Şablondan başla", "Start from a template")}>
      {(id) => (
        <Select
          id={id}
          value=""
          onChange={(e) => {
            const t = items.find((x) => x.id === e.target.value);
            if (t) onPick(t);
          }}
        >
          <option value="">{L("Şablon seçin…", "Pick a template…")}</option>
          {items.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </Select>
      )}
    </Field>
  );
}

function SaveTemplate({
  name,
  tier,
  title,
  body,
  en,
  onSaved,
}: {
  name: string;
  tier: Tier;
  title: string;
  body: string;
  en: { title: string; body: string };
  onSaved: () => void;
}) {
  const L = useL();
  const toast = useToasts();
  const save = useAdminMutation(
    () =>
      adminFetch("POST", "push/templates", {
        name: name.trim(),
        tier,
        title: title.trim(),
        body: body.trim(),
        ...(en.title.trim() && en.body.trim()
          ? { variants: { en: { title: en.title.trim(), body: en.body.trim() } } }
          : {}),
      }),
    {
      invalidate: [["push", "templates"]],
      onDone: () => {
        toast.ok(L("Şablon kaydedildi", "Template saved"));
        onSaved();
      },
      onFail: (e) => toast.fail(e.message),
    },
  );
  return (
    <Btn
      variant="ghost"
      icon={<Save className="size-4" aria-hidden />}
      disabled={!name.trim() || !title.trim() || !body.trim()}
      loading={save.isPending}
      onClick={() => save.mutate(undefined)}
    >
      {L("Şablon kaydet", "Save template")}
    </Btn>
  );
}

function TestDevices() {
  const L = useL();
  const toast = useToasts();
  const now = useNow(1000);
  const list = useAdminQuery<{ items: TestDevice[] }>(["push", "test-devices"], "push/test-devices");
  const [code, setCode] = useState<{ code: string; expiresAt: string } | null>(null);
  const [label, setLabel] = useState("");
  const pair = useAdminMutation(
    () =>
      adminFetch<{ code: string; expiresAt: string }>(
        "POST",
        "push/test-devices/pairing",
        label.trim() ? { label: label.trim() } : {},
      ),
    {
      onDone: (r) => setCode(r),
      onFail: (e) => toast.fail(e.message),
    },
  );
  const remove = useAdminMutation((id: string) => adminFetch("DELETE", `push/test-devices/${id}`), {
    invalidate: [["push"]],
    onDone: () => toast.ok(L("Kaldırıldı", "Removed")),
    onFail: (e) => toast.fail(e.message),
  });
  const left = code ? Math.max(0, Math.ceil((Date.parse(code.expiresAt) - now) / 1000)) : 0;
  return (
    <Card title={L("Test cihazları", "Test devices")} bodyClassName="flex flex-col gap-3">
      <p className="text-[12.5px] text-text-2">
        {L(
          "Kod üretin, uygulamada Ben > Bildirimler > Yönetici eşleştirme kodu alanına yazın. Cihaz test listesine girer.",
          "Create a code and type it in the app under Me > Notifications > Admin pairing code. The device joins the test list.",
        )}
      </p>
      <div className="flex gap-2">
        <Input
          aria-label={L("Cihaz adı", "Device name")}
          placeholder={L("Ofis iPhone", "Office iPhone")}
          value={label}
          onChange={(e) => setLabel(e.target.value)}
        />
        <Btn
          variant="secondary"
          loading={pair.isPending}
          icon={<Smartphone className="size-4" aria-hidden />}
          onClick={() => pair.mutate(undefined)}
        >
          {L("Kod üret", "Get code")}
        </Btn>
      </div>
      {code && left > 0 ? (
        <div className="rounded-md bg-brand-soft p-3 text-center">
          <div className="font-mono text-[28px] font-bold tracking-[0.3em] text-brand-soft-text">
            {code.code}
          </div>
          <div className="text-[0.8125rem] text-text-2">
            {L(
              `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")} içinde geçerli`,
              `valid for ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`,
            )}
          </div>
        </div>
      ) : null}
      <Async
        q={list}
        rows={2}
        isEmpty={(d) => d.items.length === 0}
        empty={
          <p className="text-[0.875rem] text-text-3">
            {L("Kayıtlı test cihazı yok.", "No test device registered.")}
          </p>
        }
      >
        {(d) => (
          <ul className="flex flex-col gap-1.5">
            {d.items.map((t) => (
              <li
                key={t.deviceId}
                className="flex items-center justify-between gap-2 rounded-md border border-border p-2.5 text-[0.875rem]"
              >
                <span className="min-w-0">
                  <span className="font-semibold">{t.label}</span>
                  <span className="text-text-3">
                    {" "}
                    · {t.platform} · {t.locale} ·{" "}
                    {t.tokens > 0 ? L("anlık", "push") : L("yalnız kutu", "inbox only")}
                  </span>
                </span>
                <Btn
                  size="sm"
                  variant="ghost"
                  aria-label={L("Kaldır", "Remove")}
                  icon={<Trash2 className="size-4" aria-hidden />}
                  onClick={() => remove.mutate(t.deviceId)}
                />
              </li>
            ))}
          </ul>
        )}
      </Async>
    </Card>
  );
}
