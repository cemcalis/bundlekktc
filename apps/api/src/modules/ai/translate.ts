import { createHash } from "node:crypto";
import { createTranslator, foldTr, LIMITS } from "@ada/shared";
import { clampExcerpt } from "../content/policy";
import { callProvider, isLlm, type LoadedItem, loadArticleItem, providerFor } from "./pipeline";
import { PROMPT_VERSION } from "./prompts";
import { findRows, upsertOutput } from "./store";
import { extractNumbers, wordCount } from "./text";
import type { AiDeps, TranslateGen } from "./types";

export interface TranslationResult {
  state: "ok" | "unavailable" | "refused";
  reason: string | null;
  headline: string | null;
  excerpt: string | null;
  /** "AI çevirisi" */
  label: string;
  generatedAt: string | null;
}

const sameNumbers = (a: string, b: string): boolean => {
  const x = new Set(extractNumbers(a));
  const y = new Set(extractNumbers(b));
  return x.size === y.size && [...x].every((n) => y.has(n));
};

/** EN->TR translation of headline + excerpt only (CONTENT-POLICY 5.9). Never the article body. */
export async function translateStoryText(
  deps: AiDeps,
  articleRef: string,
  target: "tr" | "en" = "tr",
): Promise<TranslationResult> {
  const label = createTranslator(target)("ai.translationLabel");
  const none = (state: TranslationResult["state"], reason: string): TranslationResult => ({
    state,
    reason,
    headline: null,
    excerpt: null,
    label,
    generatedAt: null,
  });
  const item: (LoadedItem & { lang: string }) | undefined = loadArticleItem(deps, articleRef);
  if (!item) return none("unavailable", "not_found");
  if (item.lang === target) return none("unavailable", "same_language");
  if (!item.aiAllowed || !item.excerptAllowed) return none("refused", "source_policy");
  const provider = providerFor(deps);
  if (!isLlm(provider)) return none("unavailable", "no_provider");

  const hash = createHash("sha256")
    .update(JSON.stringify([item.title, item.excerpt, target]))
    .digest("hex");
  const model = provider.modelFor("fast");
  const cached = findRows(deps, "article", item.articleId, hash, model, PROMPT_VERSION).find(
    (r) => r.kind === "translation",
  );
  const fromRow = (r: {
    status: string;
    output_json: string | null;
    created_at: string;
    refusal_reason: string | null;
  }): TranslationResult => {
    if (r.status !== "ok" || !r.output_json) return none("refused", r.refusal_reason ?? "gate");
    const j = JSON.parse(r.output_json) as TranslateGen;
    return {
      state: "ok",
      reason: null,
      headline: j.headline,
      excerpt: j.excerpt,
      label,
      generatedAt: r.created_at,
    };
  };
  if (cached) return fromRow(cached);

  let gen: TranslateGen;
  let usedModel = model;
  try {
    const res = await callProvider(deps, provider, {
      payload: {
        task: "translate",
        headline: item.title,
        excerpt: item.excerpt,
        sourceLang: item.lang,
        target,
      },
      tier: "fast",
      maxTokens: 500,
    });
    gen = res.data as TranslateGen;
    usedModel = res.model;
  } catch (err) {
    deps.log.warn({ err }, "translation unavailable");
    return none("unavailable", "error");
  }
  const lenOk = (src: string, dst: string, max: number) =>
    dst.trim().length > 0 &&
    dst.length <= max &&
    wordCount(dst) <= wordCount(src) * 2.2 + 3 &&
    wordCount(dst) >= wordCount(src) * 0.3;
  const excerpt = clampExcerpt(gen.excerpt, { excerptAllowed: true, excerptMax: 300 } as Parameters<
    typeof clampExcerpt
  >[1]);
  const ok =
    lenOk(item.title, gen.headline, LIMITS.headlineMax) &&
    (item.excerpt.length === 0 || lenOk(item.excerpt, gen.excerpt, 400)) &&
    sameNumbers(`${item.title} ${item.excerpt}`, `${gen.headline} ${gen.excerpt}`) &&
    foldTr(gen.headline) !== foldTr(item.title);
  upsertOutput(deps, {
    kind: "translation",
    subjectKind: "article",
    subjectId: item.articleId,
    inputHash: hash,
    model: usedModel,
    promptVersion: PROMPT_VERSION,
    status: ok ? "ok" : "refused",
    lang: target,
    outputJson: ok ? { headline: gen.headline.trim(), excerpt } : undefined,
    refusalReason: ok ? null : "gate",
    gates: ok ? [] : ["size"],
    inputArticleIds: [item.articleId],
  });
  return ok
    ? {
        state: "ok",
        reason: null,
        headline: gen.headline.trim(),
        excerpt,
        label,
        generatedAt: new Date(deps.clock.now()).toISOString(),
      }
    : none("refused", "gate");
}
