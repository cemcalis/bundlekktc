"use client";

import type { CatalogPackage, CatalogSuggestions } from "@ada/shared";
import { Check } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Chip } from "@/components/ui/Chip";
import { useToast } from "@/components/ui/Toast";
import { useRouter } from "@/i18n/navigation";
import { track } from "@/lib/analytics";
import { cn } from "@/lib/cn";
import { useProfile } from "../profile/ProfileProvider";
import { applyOnboarding, fetchSuggestions } from "./api";
import { fmt } from "./copy";
import { PackageIcon } from "./PackageIcon";
import { useCopy } from "./useCopy";

/**
 * Interest-chip onboarding. Skippable, no account: nothing is stored (and no device exists) until "Akışımı oluştur".
 * Suggestions are recomputed by the API from the picks (cold start from district + interests).
 */
export function InterestsFlow({ initial }: { initial: CatalogSuggestions }) {
  const c = useCopy();
  const router = useRouter();
  const toast = useToast();
  const p = useProfile();
  const [sugg, setSugg] = useState(initial);
  const [interests, setInterests] = useState<string[]>([]);
  const [district, setDistrict] = useState<string | null>(null);
  const [packageIds, setPackageIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const ctl = new AbortController();
    const t = setTimeout(() => {
      fetchSuggestions(interests, district, ctl.signal)
        .then((s) => setSugg((cur) => ({ ...s, interests: cur.interests })))
        .catch(() => undefined);
    }, 200);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
  }, [interests, district]);

  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const picked = interests.length + packageIds.length + (district ? 1 : 0);

  async function save() {
    if (busy) return;
    setBusy(true);
    setError(false);
    try {
      if (!(await p.ensureDevice())) throw new Error("device");
      await applyOnboarding({ interests, packageIds, ...(district ? { district } : {}) });
      track("follow", { id: "onboarding" });
      await p.reload();
      toast.show(c.onbDone);
      router.push("/");
    } catch {
      setError(true);
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-8">
      <section aria-labelledby="onb-chips" className="flex flex-col gap-3">
        <h2 id="onb-chips" className="ada-t-h3">
          {c.onbChips}
        </h2>
        <ul className="flex flex-wrap gap-2">
          {sugg.interests.map((i) => {
            const on = interests.includes(i.id);
            return (
              <li key={i.id}>
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => setInterests((l) => toggle(l, i.id))}
                  className={cn(
                    "ada-press relative inline-flex min-h-11 items-center gap-2 rounded-pill border px-4 text-sm font-semibold transition-colors",
                    on
                      ? "border-brand bg-brand text-brand-contrast"
                      : "border-border-strong bg-surface text-text-1 hover:bg-bg-sunken",
                  )}
                >
                  {on ? <Check aria-hidden className="size-4" strokeWidth={2.5} /> : null}
                  {i.name}
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-labelledby="onb-district" className="flex flex-col gap-3">
        <div>
          <h2 id="onb-district" className="ada-t-h3">
            {c.onbDistrict}
          </h2>
          <p className="ada-t-body-sm text-text-2">{c.onbDistrictHint}</p>
        </div>
        <ul className="flex flex-wrap gap-2">
          {sugg.districts.map((d) => (
            <li key={d.id}>
              <Chip
                variant="follow"
                selected={district === d.id}
                onClick={() => setDistrict(district === d.id ? null : d.id)}
              >
                {d.name}
              </Chip>
            </li>
          ))}
        </ul>
      </section>

      {sugg.packages.length > 0 ? (
        <section aria-labelledby="onb-pkgs" className="flex flex-col gap-3">
          <div>
            <h2 id="onb-pkgs" className="ada-t-h3">
              {c.onbSuggested}
            </h2>
            {!sugg.coldStart ? <p className="ada-t-body-sm text-text-2">{c.onbSuggestedHint}</p> : null}
          </div>
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {sugg.packages.map((pkg: CatalogPackage) => {
              const on = packageIds.includes(pkg.id);
              return (
                <li key={pkg.id}>
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => setPackageIds((l) => toggle(l, pkg.id))}
                    className={cn(
                      "ada-press flex w-full items-start gap-3 rounded-lg border p-3 text-start transition-colors",
                      on ? "border-brand bg-brand-soft" : "border-border bg-surface hover:bg-bg-sunken",
                    )}
                  >
                    <PackageIcon icon={pkg.icon} />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="ada-t-label">{pkg.name}</span>
                      <span className="ada-t-body-sm line-clamp-2 text-text-2">{pkg.description}</span>
                    </span>
                    <span
                      aria-hidden
                      className={cn(
                        "mt-1 inline-flex size-6 shrink-0 items-center justify-center rounded-pill border",
                        on ? "border-brand bg-brand text-brand-contrast" : "border-border-strong",
                      )}
                    >
                      {on ? <Check className="size-3.5" strokeWidth={3} /> : null}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      <div className="sticky bottom-0 -mx-4 flex flex-col gap-2 border-t border-border bg-bg px-4 py-3 pb-[max(12px,env(safe-area-inset-bottom))] md:static md:mx-0 md:border-0 md:bg-transparent md:p-0">
        {error ? (
          <p role="alert" className="ada-t-body-sm text-breaking">
            {c.onbError}
          </p>
        ) : null}
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <Button size="lg" disabled={busy || picked === 0} onClick={() => void save()}>
            {busy ? c.onbSaving : picked > 0 ? fmt(c.onbContinueN, { n: picked }) : c.onbContinue}
          </Button>
          <Button variant="ghost" size="lg" onClick={() => router.push("/")}>
            {c.onbSkip}
          </Button>
        </div>
        <p className="ada-t-body-sm text-text-3">{c.onbPrivacy}</p>
      </div>
    </div>
  );
}
