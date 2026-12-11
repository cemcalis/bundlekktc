import { activeSubscribers } from "../subscribers";
import { type Adapter, errText, graph, type PublishPayload, type PublishResult } from "./types";

/**
 * WhatsApp Cloud API to the opted-in list. Outside the 24 h service window only template messages are accepted:
 * set WHATSAPP_TEMPLATE_DIGEST (approved template with ONE body variable and language tr) to broadcast.
 * Without a template the engine sends free-form text/image, which only reaches users with an open window.
 */
export const WA_DAILY_RECIPIENT_CAP = 250; // new-portfolio messaging limit (docs); raise via WHATSAPP_DAILY_LIMIT

export const whatsappAdapter: Adapter = {
  channel: "whatsapp",
  configured: (deps) => !!(deps.config.WHATSAPP_PHONE_NUMBER_ID && deps.config.WHATSAPP_ACCESS_TOKEN),
  async publish(deps, p: PublishPayload): Promise<PublishResult> {
    const token = deps.config.WHATSAPP_ACCESS_TOKEN as string;
    const phone = deps.config.WHATSAPP_PHONE_NUMBER_ID as string;
    const cap = Number(process.env.WHATSAPP_DAILY_LIMIT ?? WA_DAILY_RECIPIENT_CAP);
    const recipients = activeSubscribers(deps, cap);
    if (recipients.length === 0) return { ok: false, error: "no opted-in recipients" };
    const template = process.env.WHATSAPP_TEMPLATE_DIGEST;
    let delivered = 0;
    let firstId: string | undefined;
    let lastError = "";
    for (const to of recipients) {
      try {
        const body: Record<string, unknown> = template
          ? {
              messaging_product: "whatsapp",
              to,
              type: "template",
              template: {
                name: template,
                language: { code: "tr" },
                components: [
                  {
                    type: "body",
                    parameters: [
                      { type: "text", text: p.caption.replace(/\s*\n+\s*/g, " | ").slice(0, 1000) },
                    ],
                  },
                ],
              },
            }
          : p.mediaUrls[0]
            ? {
                messaging_product: "whatsapp",
                to,
                type: "image",
                image: { link: p.mediaUrls[0], caption: p.caption.slice(0, 1024) },
              }
            : {
                messaging_product: "whatsapp",
                to,
                type: "text",
                text: { body: p.caption, preview_url: true },
              };
        const r = await graph<{ messages?: { id: string }[] }>(
          deps,
          "POST",
          `/${phone}/messages`,
          token,
          body,
        );
        if (r.ok && r.data.messages?.[0]) {
          delivered++;
          firstId ??= r.data.messages[0].id;
        } else lastError = errText(r.data, `status ${r.status}`);
      } catch (e) {
        lastError = `network: ${(e as Error).message}`;
      }
    }
    return delivered > 0
      ? { ok: true, externalId: firstId }
      : { ok: false, error: lastError || "no message delivered", retryable: true };
  },
};
