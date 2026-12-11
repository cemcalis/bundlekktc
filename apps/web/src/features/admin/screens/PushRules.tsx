"use client";

import { CATEGORIES } from "@ada/shared";
import { RotateCcw, Save } from "lucide-react";
import { useEffect, useState } from "react";
import { adminFetch, useAdminMutation, useAdminQuery } from "../client";
import { useL, useToasts } from "../runtime";
import { Async, Btn, Card, ConfirmDialog, Input, Select, Toggle, Warn } from "../ui";
import { NumField, type Rules, SettingRow, TagInput } from "./PushShared";

interface RulesRes {
  rules: Rules;
}
interface SourceLite {
  id: string;
  name: string;
}

export function PushRules() {
  const L = useL();
  const toast = useToasts();
  const q = useAdminQuery<RulesRes>(["push", "rules"], "push/rules");
  const sources = useAdminQuery<{ items: SourceLite[] }>(["sources", "push"], "sources");
  const [draft, setDraft] = useState<Rules | null>(null);
  const [resetAsk, setResetAsk] = useState(false);
  useEffect(() => {
    if (q.data && !draft) setDraft(q.data.rules);
  }, [q.data, draft]);
  const dirty = !!draft && !!q.data && JSON.stringify(draft) !== JSON.stringify(q.data.rules);
  const save = useAdminMutation(() => adminFetch<RulesRes>("PUT", "push/rules", draft), {
    invalidate: [["push"]],
    onDone: (r) => {
      setDraft(r.rules);
      toast.ok(L("Kurallar kaydedildi", "Rules saved"));
    },
    onFail: (e) => toast.fail(e.message),
  });
  const reset = useAdminMutation(() => adminFetch<RulesRes>("POST", "push/rules/reset"), {
    invalidate: [["push"]],
    onDone: (r) => {
      setDraft(r.rules);
      setResetAsk(false);
      toast.ok(L("Varsayılanlara dönüldü", "Back to defaults"));
    },
    onFail: (e) => toast.fail(e.message),
  });
  const srcList = sources.data?.items.map((s) => ({ value: s.id, label: s.name })) ?? [];

  return (
    <Async q={q} rows={6}>
      {() =>
        draft ? (
          <div className="flex flex-col gap-5">
            <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-surface p-3 shadow-[var(--ada-shadow-e1)]">
              <p className="text-[0.875rem] text-text-2">
                {dirty
                  ? L("Kaydedilmemiş değişiklikler var.", "You have unsaved changes.")
                  : L(
                      "Kurallar yeni haberlere hemen uygulanır (yaklaşık 20 sn içinde).",
                      "Rules apply to new stories right away (within ~20 s).",
                    )}
              </p>
              <div className="flex gap-2">
                <Btn
                  variant="ghost"
                  icon={<RotateCcw className="size-4" aria-hidden />}
                  onClick={() => setResetAsk(true)}
                >
                  {L("Varsayılan", "Defaults")}
                </Btn>
                <Btn
                  variant="primary"
                  icon={<Save className="size-4" aria-hidden />}
                  disabled={!dirty}
                  loading={save.isPending}
                  onClick={() => save.mutate(undefined)}
                >
                  {L("Kaydet", "Save")}
                </Btn>
              </div>
            </div>

            <Card title={L("Otomatik bildirimler", "Automatic pushes")}>
              <SettingRow
                title={L("Otomatik bildirimler açık", "Automatic pushes on")}
                hint={L(
                  "Kapalıysa yalnızca elle gönderdiğiniz bildirimler gider.",
                  "When off, only pushes you send by hand go out.",
                )}
              >
                <Toggle
                  checked={draft.autoEnabled}
                  onChange={(v) => setDraft({ ...draft, autoEnabled: v })}
                  label={L("Otomatik bildirimler", "Automatic pushes")}
                />
              </SettingRow>
              <SettingRow
                title={L("Sakin metin", "Calm text")}
                hint={L(
                  "Bağıran büyük harfleri, emojiyi ve '!!!' işaretlerini temizler. Kelimeler ve sayılar değişmez.",
                  "Removes shouting, emoji and '!!!'. Words and numbers are never changed.",
                )}
              >
                <Toggle
                  checked={draft.calmRewrite}
                  onChange={(v) => setDraft({ ...draft, calmRewrite: v })}
                  label={L("Sakin metin", "Calm text")}
                />
              </SettingRow>
              <SettingRow
                title={L("Seçim dönemi davranışı", "Election-mode behaviour")}
                hint={L(
                  "Hukuki kapılar (siyasi haber, hassas içerik) her zaman geçerlidir; bu ek bir önlemdir.",
                  "Legal gates (political and sensitive stories) always apply; this is an extra precaution.",
                )}
              >
                <Select
                  aria-label={L("Seçim modu", "Election mode")}
                  className="w-auto"
                  value={draft.electionMode}
                  onChange={(e) =>
                    setDraft({ ...draft, electionMode: e.target.value as Rules["electionMode"] })
                  }
                >
                  <option value="normal">{L("Normal", "Normal")}</option>
                  <option value="official-only">
                    {L("Yalnız resmî/ajans kaynağı olanlar", "Only with an official/agency source")}
                  </option>
                  <option value="pause-auto">
                    {L("Otomatik bildirimi durdur", "Pause automatic pushes")}
                  </option>
                </Select>
              </SettingRow>
            </Card>

            <Card title={L("Onay adımı (son dakika)", "Approval step (breaking)")}>
              <SettingRow
                title={L("Son dakika bildirimleri onay beklesin", "Hold breaking pushes for approval")}
                hint={L(
                  "Süre dolunca bildirim kendiliğinden gider; siz önce reddederseniz hiç gitmez.",
                  "When the countdown ends the push goes out by itself, unless you reject it first.",
                )}
              >
                <Toggle
                  checked={draft.approval.enabled}
                  onChange={(v) => setDraft({ ...draft, approval: { ...draft.approval, enabled: v } })}
                  label={L("Onay adımı", "Approval step")}
                />
              </SettingRow>
              <SettingRow title={L("Otomatik gönderim süresi", "Auto-send after")}>
                <NumField
                  label={L("Saniye", "Seconds")}
                  value={draft.approval.autoSendSec}
                  min={10}
                  max={900}
                  unit={L("sn", "s")}
                  onChange={(v) => setDraft({ ...draft, approval: { ...draft.approval, autoSendSec: v } })}
                />
              </SettingRow>
            </Card>

            <Card title={L("Son dakika eşikleri", "Breaking thresholds")}>
              <SettingRow title={L("Son dakika bildirimi açık", "Breaking pushes on")}>
                <Toggle
                  checked={draft.breaking.enabled}
                  onChange={(v) => setDraft({ ...draft, breaking: { ...draft.breaking, enabled: v } })}
                  label={L("Son dakika", "Breaking")}
                />
              </SettingRow>
              <SettingRow
                title={L("En az kaç kaynak", "Minimum sources")}
                hint={L(
                  "Aynı olayı bu kadar farklı kaynak haber verirse gider.",
                  "Goes out when this many different sources report the same event.",
                )}
              >
                <NumField
                  label={L("Kaynak sayısı", "Source count")}
                  value={draft.breaking.minSources}
                  min={1}
                  max={10}
                  onChange={(v) => setDraft({ ...draft, breaking: { ...draft.breaking, minSources: v } })}
                />
              </SettingRow>
              <SettingRow
                title={L("Zaman penceresi", "Time window")}
                hint={L(
                  "Kaynakların haberi bu süre içinde vermesi gerekir.",
                  "The sources must report within this window.",
                )}
              >
                <NumField
                  label={L("Dakika", "Minutes")}
                  value={draft.breaking.windowMin}
                  min={5}
                  max={180}
                  unit={L("dk", "min")}
                  onChange={(v) => setDraft({ ...draft, breaking: { ...draft.breaking, windowMin: v } })}
                />
              </SettingRow>
              <SettingRow
                title={L("Kaynak güvenilirlik toplamı", "Source authority sum")}
                hint={L(
                  "Her kaynağın ağırlığı (0,1-1) toplanır. Küçük ağırlıklı kaynaklar tek başına yetmez.",
                  "Source weights (0.1-1) are added up. Low-weight sources alone are not enough.",
                )}
              >
                <NumField
                  label={L("Toplam ağırlık", "Weight sum")}
                  value={draft.breaking.minWeightSum}
                  min={0}
                  max={10}
                  step={0.1}
                  onChange={(v) => setDraft({ ...draft, breaking: { ...draft.breaking, minWeightSum: v } })}
                />
              </SettingRow>
              <SettingRow
                title={L("Ajans / resmî kaynak yeterli", "An agency / official source is enough")}
                hint={L(
                  "Ağırlığı bu değerin üstündeki ajans veya resmî kaynak varsa daha az kaynak yeter.",
                  "With an agency/official source above this weight, fewer sources are needed.",
                )}
              >
                <span className="flex flex-wrap items-center justify-end gap-3">
                  <NumField
                    label={L("Ağırlık eşiği", "Weight threshold")}
                    value={draft.breaking.authorityWeight}
                    min={0.1}
                    max={1}
                    step={0.05}
                    onChange={(v) =>
                      setDraft({ ...draft, breaking: { ...draft.breaking, authorityWeight: v } })
                    }
                  />
                  <NumField
                    label={L("En az kaynak", "Min sources")}
                    value={draft.breaking.minSourcesAuthority}
                    min={1}
                    max={5}
                    unit={L("kaynak", "sources")}
                    onChange={(v) =>
                      setDraft({ ...draft, breaking: { ...draft.breaking, minSourcesAuthority: v } })
                    }
                  />
                </span>
              </SettingRow>
              <SettingRow
                title={L("Hız: kısa sürede çok kaynak", "Velocity: many sources fast")}
                hint={L(
                  "Bu kadar kaynak bu kısa sürede yazarsa başka koşul aranmaz.",
                  "This many sources in this short time needs no other condition.",
                )}
              >
                <span className="flex flex-wrap items-center justify-end gap-3">
                  <NumField
                    label={L("Kaynak", "Sources")}
                    value={draft.breaking.velocitySources}
                    min={2}
                    max={20}
                    unit={L("kaynak", "sources")}
                    onChange={(v) =>
                      setDraft({ ...draft, breaking: { ...draft.breaking, velocitySources: v } })
                    }
                  />
                  <NumField
                    label={L("Dakika", "Minutes")}
                    value={draft.breaking.velocityWindowMin}
                    min={2}
                    max={60}
                    unit={L("dk", "min")}
                    onChange={(v) =>
                      setDraft({ ...draft, breaking: { ...draft.breaking, velocityWindowMin: v } })
                    }
                  />
                </span>
              </SettingRow>
              <SettingRow
                title={L("Anahtar kelimeler", "Keywords")}
                hint={L(
                  "Başlıkta geçerse az kaynak yeter. Aksan olmadan yazın (deprem, yangin).",
                  "A hit in the headline needs fewer sources. Write without diacritics (deprem, yangin).",
                )}
                stack
              >
                <div className="max-w-xl">
                  <TagInput
                    label={L("Anahtar kelime", "Keyword")}
                    value={draft.breaking.keywords}
                    onChange={(v) => setDraft({ ...draft, breaking: { ...draft.breaking, keywords: v } })}
                    placeholder={L("kelime yazıp Enter", "type a word, Enter")}
                  />
                </div>
              </SettingRow>
              <SettingRow title={L("Anahtar kelimede en az kaynak", "Sources needed on a keyword hit")}>
                <NumField
                  label={L("Kaynak", "Sources")}
                  value={draft.breaking.keywordMinSources}
                  min={1}
                  max={5}
                  onChange={(v) =>
                    setDraft({ ...draft, breaking: { ...draft.breaking, keywordMinSources: v } })
                  }
                />
              </SettingRow>
              <SettingRow
                title={L("Sıralama modülünün 'son dakika' işareti", "Ranking module's breaking flag")}
                hint={L(
                  "Haber akışındaki 'Son dakika' etiketi de bildirim tetikleyebilsin.",
                  "Let the feed's Breaking tag also trigger a push.",
                )}
              >
                <Toggle
                  checked={draft.breaking.useRankFlag}
                  onChange={(v) => setDraft({ ...draft, breaking: { ...draft.breaking, useRankFlag: v } })}
                  label={L("Sıralama işareti", "Rank flag")}
                />
              </SettingRow>
              <SettingRow
                title={L("Bölgeler", "Regions")}
                hint={L(
                  "Hangi bölgelerin haberleri son dakika bildirimi olabilir.",
                  "Which regions' stories may become a breaking push.",
                )}
              >
                <div className="flex flex-wrap gap-2">
                  {(["kktc", "tr", "world"] as const).map((r) => (
                    <label
                      key={r}
                      className="inline-flex min-h-10 items-center gap-2 rounded-md border border-border px-3 text-[0.9375rem]"
                    >
                      <input
                        type="checkbox"
                        className="size-4 accent-brand"
                        checked={draft.breaking.regions.includes(r)}
                        onChange={() =>
                          setDraft({
                            ...draft,
                            breaking: {
                              ...draft.breaking,
                              regions: draft.breaking.regions.includes(r)
                                ? draft.breaking.regions.filter((x) => x !== r)
                                : [...draft.breaking.regions, r],
                            },
                          })
                        }
                      />
                      {r === "kktc" ? "KKTC" : r === "tr" ? L("Türkiye", "Turkey") : L("Dünya", "World")}
                    </label>
                  ))}
                </div>
              </SettingRow>
              <SettingRow
                title={L("En fazla haber yaşı", "Maximum story age")}
                hint={L("Bundan eski haber için bildirim gitmez.", "Older stories never trigger a push.")}
              >
                <NumField
                  label={L("Saat", "Hours")}
                  value={draft.breaking.maxAgeHours}
                  min={0.25}
                  max={12}
                  step={0.25}
                  unit={L("saat", "h")}
                  onChange={(v) => setDraft({ ...draft, breaking: { ...draft.breaking, maxAgeHours: v } })}
                />
              </SettingRow>
            </Card>

            <Card title={L("Önemli haberler", "Important stories")}>
              <SettingRow
                title={L("Önemli haber bildirimi açık", "Important pushes on")}
                hint={L(
                  "Son dakika olmayan ama çok kaynaklı ve ilgi gören haberler, 'Önemli haberler'i açan kullanıcılara gider.",
                  "Not breaking, but widely covered and hot stories go to users who switched on Important stories.",
                )}
              >
                <Toggle
                  checked={draft.important.enabled}
                  onChange={(v) => setDraft({ ...draft, important: { ...draft.important, enabled: v } })}
                  label={L("Önemli haberler", "Important stories")}
                />
              </SettingRow>
              <SettingRow title={L("En az kaynak", "Minimum sources")}>
                <NumField
                  label={L("Kaynak", "Sources")}
                  value={draft.important.minSources}
                  min={2}
                  max={10}
                  onChange={(v) => setDraft({ ...draft, important: { ...draft.important, minSources: v } })}
                />
              </SettingRow>
              <SettingRow title={L("En az ilgi puanı (0-100)", "Minimum heat (0-100)")}>
                <NumField
                  label={L("Puan", "Heat")}
                  value={draft.important.minHeat}
                  min={0}
                  max={100}
                  onChange={(v) => setDraft({ ...draft, important: { ...draft.important, minHeat: v } })}
                />
              </SettingRow>
              <SettingRow title={L("Günde en fazla", "At most per day")}>
                <NumField
                  label={L("Adet", "Count")}
                  value={draft.important.maxPerDay}
                  min={0}
                  max={20}
                  unit={L("haber", "stories")}
                  onChange={(v) => setDraft({ ...draft, important: { ...draft.important, maxPerDay: v } })}
                />
              </SettingRow>
            </Card>

            <Card title={L("Kategoriler", "Categories")}>
              <p className="mb-2 text-[12.5px] text-text-2">
                {L(
                  "Kapalı kategoriler hiçbir otomatik bildirimi tetiklemez.",
                  "Switched-off categories never trigger an automatic push.",
                )}
              </p>
              <div className="grid grid-cols-1 gap-x-6 sm:grid-cols-2">
                {CATEGORIES.map((c) => (
                  <SettingRow key={c.slug} title={L(c.tr, c.en)}>
                    <Toggle
                      checked={draft.categories[c.slug] !== false}
                      onChange={(v) =>
                        setDraft({ ...draft, categories: { ...draft.categories, [c.slug]: v } })
                      }
                      label={L(c.tr, c.en)}
                    />
                  </SettingRow>
                ))}
              </div>
            </Card>

            <Card
              title={L("Kaynak ve konu izinleri", "Source and topic allow/deny")}
              bodyClassName="grid grid-cols-1 gap-5 md:grid-cols-2"
            >
              <div className="flex flex-col gap-1.5">
                <span className="ada-t-label-sm text-text-2">
                  {L("Bu kaynaklar asla tetiklemesin", "Sources that never trigger")}
                </span>
                <TagInput
                  label={L("Yasaklı kaynak", "Denied source")}
                  value={draft.sources.deny}
                  onChange={(v) => setDraft({ ...draft, sources: { ...draft.sources, deny: v } })}
                  list={srcList}
                  placeholder={L("kaynak kodu", "source id")}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <span className="ada-t-label-sm text-text-2">
                  {L(
                    "Yalnız bu kaynaklar tetiklesin (boş = hepsi)",
                    "Only these sources may trigger (empty = all)",
                  )}
                </span>
                <TagInput
                  label={L("İzinli kaynak", "Allowed source")}
                  value={draft.sources.allowOnly}
                  onChange={(v) => setDraft({ ...draft, sources: { ...draft.sources, allowOnly: v } })}
                  list={srcList}
                  placeholder={L("kaynak kodu", "source id")}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <span className="ada-t-label-sm text-text-2">
                  {L("Bu konular asla tetiklemesin", "Topics that never trigger")}
                </span>
                <TagInput
                  label={L("Yasaklı konu", "Denied topic")}
                  value={draft.topics.deny}
                  onChange={(v) => setDraft({ ...draft, topics: { ...draft.topics, deny: v } })}
                  placeholder={L("konu kodu", "topic slug")}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <span className="ada-t-label-sm text-text-2">
                  {L("Yalnız bu konular (boş = hepsi)", "Only these topics (empty = all)")}
                </span>
                <TagInput
                  label={L("İzinli konu", "Allowed topic")}
                  value={draft.topics.allowOnly}
                  onChange={(v) => setDraft({ ...draft, topics: { ...draft.topics, allowOnly: v } })}
                  placeholder={L("konu kodu", "topic slug")}
                />
              </div>
            </Card>

            <Card title={L("Sınırlar ve sessiz saatler", "Limits and quiet hours")}>
              <SettingRow
                title={L("Saatte en fazla haber", "Stories per hour")}
                hint={L(
                  "Tüm kullanıcılara giden otomatik haber sayısı (yoğun günde taşmayı önler).",
                  "Automatic stories pushed to everybody (prevents floods on busy days).",
                )}
              >
                <NumField
                  label={L("Adet", "Count")}
                  value={draft.limits.maxPerHour}
                  min={1}
                  max={30}
                  onChange={(v) => setDraft({ ...draft, limits: { ...draft.limits, maxPerHour: v } })}
                />
              </SettingRow>
              <SettingRow title={L("Günde en fazla haber", "Stories per day")}>
                <NumField
                  label={L("Adet", "Count")}
                  value={draft.limits.maxPerDay}
                  min={1}
                  max={100}
                  onChange={(v) => setDraft({ ...draft, limits: { ...draft.limits, maxPerDay: v } })}
                />
              </SettingRow>
              <SettingRow
                title={L("İki 'önemli' bildirim arası", "Gap between two 'important' pushes")}
                hint={L(
                  "Aynı kişiye arka arkaya gitmesin; araya giren haber kutuda bekler. Son dakika bundan etkilenmez.",
                  "Never back to back for one person; the held one waits in the inbox. Breaking is not affected.",
                )}
              >
                <NumField
                  label={L("Dakika", "Minutes")}
                  value={draft.limits.minGapMin}
                  min={0}
                  max={240}
                  unit={L("dk", "min")}
                  onChange={(v) => setDraft({ ...draft, limits: { ...draft.limits, minGapMin: v } })}
                />
              </SettingRow>
              <SettingRow
                title={L("Sunucu sessiz saati (KKTC)", "Server quiet window (Nicosia)")}
                hint={L(
                  "Kullanıcının kendi sessiz saatinden ayrıdır; bu pencerede otomatik bildirimler yalnız kutuya düşer.",
                  "Separate from each user's own quiet hours; inside it automatic pushes only reach the inbox.",
                )}
              >
                <span className="flex flex-wrap items-center justify-end gap-3">
                  <Toggle
                    checked={draft.quietHours.enabled}
                    onChange={(v) => setDraft({ ...draft, quietHours: { ...draft.quietHours, enabled: v } })}
                    label={L("Sunucu sessiz saati", "Server quiet window")}
                  />
                  <Input
                    type="time"
                    aria-label={L("Başlangıç", "From")}
                    className="w-28"
                    value={draft.quietHours.from}
                    onChange={(e) =>
                      setDraft({ ...draft, quietHours: { ...draft.quietHours, from: e.target.value } })
                    }
                  />
                  <Input
                    type="time"
                    aria-label={L("Bitiş", "To")}
                    className="w-28"
                    value={draft.quietHours.to}
                    onChange={(e) =>
                      setDraft({ ...draft, quietHours: { ...draft.quietHours, to: e.target.value } })
                    }
                  />
                </span>
              </SettingRow>
              <SettingRow
                title={L("Son dakika sunucu sessiz saatini aşsın", "Breaking ignores the server window")}
              >
                <Toggle
                  checked={draft.quietHours.breakingBypass}
                  onChange={(v) =>
                    setDraft({ ...draft, quietHours: { ...draft.quietHours, breakingBypass: v } })
                  }
                  label={L("Son dakika aşsın", "Breaking bypass")}
                />
              </SettingRow>
              <Warn tone="info">
                {L(
                  "Kullanıcıların kendi günlük sınırı (en çok 3) ve sessiz saatleri hiçbir kuralla aşılamaz.",
                  "Each user's own daily cap (max 3) and quiet hours can never be overridden by a rule.",
                )}
              </Warn>
            </Card>

            <ConfirmDialog
              open={resetAsk}
              onOpenChange={setResetAsk}
              title={L("Tüm kurallar varsayılana dönsün mü?", "Reset every rule to its default?")}
              confirmLabel={L("Varsayılana dön", "Reset")}
              busy={reset.isPending}
              onConfirm={() => reset.mutate(undefined)}
            />
          </div>
        ) : null
      }
    </Async>
  );
}
