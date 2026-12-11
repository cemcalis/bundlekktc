// biome-ignore-all lint/a11y/useSemanticElements: role=switch / role=radio buttons are the intended widgets (native checkbox cannot carry the big label layout)
"use client";

import { useLocale } from "next-intl";
import { getEasyCopy } from "./easy-copy";
import { EASY_SCALES, type EasyScale } from "./easy-mode";
import { setEasy, useEasy } from "./easy-store";

function Switch({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  hint?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-2">
      <div>
        <p className="ada-t-label">{label}</p>
        {hint ? <p className="ada-t-body-sm text-text-2">{hint}</p> : null}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={`ada-easy-keep ada-hit relative inline-flex h-8 w-14 shrink-0 items-center rounded-pill border-2 ${checked ? "border-brand bg-brand" : "border-border-strong bg-bg-sunken"}`}
      >
        <span
          className={`absolute size-5 rounded-full bg-surface shadow-e1 ${checked ? "start-8" : "start-1.5"}`}
        />
      </button>
    </div>
  );
}

/** Kolay mod block for the settings page: one switch in plain words, then its own settings. */
export function EasyModeSettings() {
  const locale = useLocale();
  const c = getEasyCopy(locale);
  const easy = useEasy();
  const names: Record<EasyScale, string> = { 1.25: c.scale125, 1.5: c.scale15, 1.75: c.scale175 };
  return (
    <section
      aria-labelledby="easy-title"
      className="flex flex-col gap-3 border-b border-border py-5 first:pt-0"
    >
      <div>
        <h2 id="easy-title" className="ada-t-h3">
          {c.title}
        </h2>
        <p className="ada-t-body-sm mt-1 text-text-2">{c.hint}</p>
      </div>
      <div className="flex flex-col rounded-lg ada-card px-4 py-2">
        <Switch checked={easy.enabled} onChange={(enabled) => setEasy({ enabled })} label={c.lead} />
        {easy.enabled ? (
          <>
            <div className="flex flex-col gap-2 border-t border-border py-3">
              <p className="ada-t-label" id="easy-scale-label">
                {c.scale}
              </p>
              <div role="radiogroup" aria-labelledby="easy-scale-label" className="grid grid-cols-3 gap-2">
                {EASY_SCALES.map((s) => (
                  <button
                    key={s}
                    type="button"
                    role="radio"
                    aria-checked={easy.scale === s}
                    onClick={() => setEasy({ scale: s })}
                    className={`ada-easy-keep rounded-md border-2 px-2 py-2 text-center font-semibold ${easy.scale === s ? "border-brand bg-brand-soft text-brand-soft-text" : "border-border-strong bg-surface text-text-1"}`}
                  >
                    {names[s]}
                    <span className="block text-[0.75em] font-normal opacity-80">
                      {Math.round(s * 100)} %
                    </span>
                  </button>
                ))}
              </div>
              <p className="ada-t-body mt-1">{c.sample}</p>
            </div>
            <div className="border-t border-border">
              <Switch
                checked={easy.contrast}
                onChange={(contrast) => setEasy({ contrast })}
                label={c.contrast}
                hint={c.contrastHint}
              />
            </div>
            <div className="border-t border-border">
              <Switch
                checked={easy.readAloud}
                onChange={(readAloud) => setEasy({ readAloud })}
                label={c.readAloud}
                hint={c.readAloudHint}
              />
            </div>
          </>
        ) : null}
      </div>
    </section>
  );
}
