import { facebookAdapter } from "./facebook";
import { instagramAdapter } from "./instagram";
import type { Adapter } from "./types";
import { whatsappAdapter } from "./whatsapp";

export const ADAPTERS: Adapter[] = [instagramAdapter, facebookAdapter, whatsappAdapter];
export const adapterFor = (channel: string): Adapter | undefined =>
  ADAPTERS.find((a) => a.channel === channel);
export type { Adapter, PublishPayload, PublishResult } from "./types";
export { facebookAdapter, instagramAdapter, whatsappAdapter };
