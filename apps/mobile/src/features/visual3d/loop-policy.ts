/** Animated mark only when motion is welcome: never in Kolay mod or with Reduce Motion, iOS or Android API 30+. */
export function canLoop(o: { reduced: boolean; senior: boolean; os: string; api: number | string }): boolean {
  if (o.reduced || o.senior) return false;
  return o.os === "ios" || (o.os === "android" && Number(o.api) >= 30);
}
