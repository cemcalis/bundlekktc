import { FEATURE_NAMES, sigmoid, type Weights } from "./model";

export interface Example {
  x: Record<(typeof FEATURE_NAMES)[number], number>;
  y: 0 | 1;
  w?: number;
}

/** Plain batch gradient descent logistic regression with L2 (bias not regularised). Deterministic. */
export function fitLogistic(
  data: Example[],
  opts: { iters?: number; lr?: number; l2?: number; init?: Weights } = {},
): Weights {
  const iters = opts.iters ?? 6000;
  const lr = opts.lr ?? 0.5;
  const l2 = opts.l2 ?? 0.01;
  const w = (opts.init ? { ...opts.init } : Object.fromEntries(FEATURE_NAMES.map((k) => [k, 0]))) as Weights;
  const total = data.reduce((s, d) => s + (d.w ?? 1), 0);
  for (let it = 0; it < iters; it++) {
    const g = Object.fromEntries(FEATURE_NAMES.map((k) => [k, 0])) as Record<string, number>;
    for (const d of data) {
      let z = 0;
      for (const k of FEATURE_NAMES) z += w[k] * d.x[k];
      const err = (sigmoid(z) - d.y) * (d.w ?? 1);
      for (const k of FEATURE_NAMES) g[k] = (g[k] ?? 0) + err * d.x[k];
    }
    for (const k of FEATURE_NAMES) w[k] -= lr * ((g[k] ?? 0) / total + (k === "bias" ? 0 : l2 * w[k]));
  }
  return w;
}
