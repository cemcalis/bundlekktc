import { hasLocale } from "next-intl";
import { getRequestConfig } from "next-intl/server";
import { growthMessages } from "@/features/growth/messages";
import { parityMessages } from "@/features/kisa/messages";
import { fallbackChain } from "./locales";
import { buildMessages, type MessageTree, mergeMessages } from "./messages";
import { routing } from "./routing";

async function loadLocal(code: string): Promise<MessageTree | undefined> {
  let base: MessageTree | undefined;
  try {
    base = (await import(`../messages/${code}.json`)).default as MessageTree;
  } catch {
    base = undefined; // no app-local file yet for this locale: falls back en -> tr
  }
  let out = base;
  for (const extra of [parityMessages[code], growthMessages[code]])
    if (extra) out = mergeMessages(out ?? {}, extra);
  return out;
}

export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const locale = hasLocale(routing.locales, requested) ? requested : routing.defaultLocale;
  const local: Record<string, MessageTree | undefined> = {};
  for (const code of fallbackChain(locale)) local[code] = await loadLocal(code);
  return { locale, messages: buildMessages(locale, local) };
});
