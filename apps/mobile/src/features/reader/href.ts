/** Route objects for the routes added by this package (typed-route cast: expo-router regenerates types on start). */
export const readerHref = (ref: string) => ({ pathname: "/reader/[ref]", params: { ref } }) as never;
export const storeHref = () => "/store" as never;
export const downloadsHref = () => "/store/downloads" as never;
export const packageHref = (id: string) => ({ pathname: "/store/package/[id]", params: { id } }) as never;
export const kisaHref = () => "/kisa" as never;
