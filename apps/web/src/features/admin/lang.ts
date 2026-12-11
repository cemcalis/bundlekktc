/** Admin language (Turkish/English only). Plain module: usable from server and client code. */
export type AdminLang = "tr" | "en";
export const LANG_COOKIE = "ada-admin-lang";
export const parseLang = (v: string | undefined | null): AdminLang => (v === "en" ? "en" : "tr");
