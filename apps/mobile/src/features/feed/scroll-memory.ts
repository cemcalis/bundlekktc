/** In-memory scroll offsets per feed tab (survives category switches, not app restarts). */
const offsets = new Map<string, number>();
export const rememberOffset = (key: string, y: number) => void offsets.set(key, y);
export const recallOffset = (key: string) => offsets.get(key) ?? 0;
