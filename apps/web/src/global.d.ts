import type { MessageKey } from "@ada/shared";
import type { growthTr } from "./features/growth/messages";
import type { parityTr } from "./features/kisa/messages";
import type { Locale } from "./i18n/routing";
import type en from "./messages/en.json";

type UnionToIntersection<U> = (U extends unknown ? (k: U) => void : never) extends (k: infer I) => void
  ? I
  : never;
type Nest<K extends string> = K extends `${infer H}.${infer T}`
  ? { [P in H]: Nest<T> }
  : { [P in K]: string };

declare module "next-intl" {
  interface AppConfig {
    Locale: Locale;
    /** App-local JSON merged with the flat `@ada/shared` dictionaries (nested by "."). */
    Messages: typeof en & typeof parityTr & typeof growthTr & UnionToIntersection<Nest<MessageKey>>;
  }
}
