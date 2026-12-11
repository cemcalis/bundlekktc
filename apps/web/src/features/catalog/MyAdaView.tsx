"use client";

import type { MyAda } from "@ada/shared";
import { useCallback, useEffect, useState } from "react";
import { Button, buttonClasses } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { EmptyState, ErrorState } from "@/components/ui/States";
import { Link } from "@/i18n/navigation";
import { useProfile } from "../profile/ProfileProvider";
import { fetchMyAda } from "./api";
import { fmt } from "./copy";
import { PackageIcon } from "./PackageIcon";
import { SourceTile } from "./SourceTile";
import { useCopy } from "./useCopy";

/** "Benim Ada'm": everything this device follows, resolved by the API; changes go through the shared profile provider. */
export function MyAdaView({ compact = false }: { compact?: boolean }) {
  const c = useCopy();
  const p = useProfile();
  const [data, setData] = useState<MyAda | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const followKey = (p.profile?.follows ?? []).map((f) => `${f.kind}:${f.ref}`).join("|");

  // biome-ignore lint/correctness/useExhaustiveDependencies: refetch whenever the follow set changes
  const load = useCallback(async () => {
    if (!p.hasDevice) {
      setData(null);
      setState("ready");
      return;
    }
    try {
      setData(await fetchMyAda());
      setState("ready");
    } catch {
      setState("error");
    }
  }, [p.hasDevice, followKey]);

  useEffect(() => {
    if (p.ready) void load();
  }, [p.ready, load]);

  if (!p.ready || state === "loading") return <Skeleton className="h-40 w-full" />;
  if (state === "error") return <ErrorState compact title={c.loadFailed} onRetry={() => void load()} />;
  if (!data || data.followCount === 0)
    return (
      <EmptyState
        compact={compact}
        title={c.myEmpty}
        text={c.myEmptyText}
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Link href="/ilgi-alanlari" className={buttonClasses({})}>
              {c.myPickInterests}
            </Link>
            <Link href="/icerik-magazasi" className={buttonClasses({ variant: "secondary" })}>
              {c.myOpenStore}
            </Link>
          </div>
        }
      />
    );

  return (
    <div className="flex flex-col gap-8">
      {data.packages.length > 0 ? (
        <section aria-labelledby="my-pkgs" className="flex flex-col gap-3">
          <h2 id="my-pkgs" className="ada-t-h3">
            {c.myPackages}
          </h2>
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {data.packages.map((x) => (
              <li key={x.package.id} className="flex items-center gap-3 rounded-lg ada-card p-3 shadow-e1">
                <PackageIcon icon={x.package.icon} />
                <Link href={x.package.path} className="flex min-w-0 flex-1 flex-col">
                  <span className="ada-t-label truncate">{x.package.name}</span>
                  <span className="ada-t-body-sm text-text-3">
                    {fmt(c.progress, { a: x.followed, b: x.total })}
                  </span>
                  <span aria-hidden className="mt-1 block h-1 overflow-hidden rounded-pill bg-bg-sunken">
                    <span
                      className="block h-full rounded-pill bg-brand"
                      style={{ width: `${Math.round((x.followed / x.total) * 100)}%` }}
                    />
                  </span>
                </Link>
                {!x.complete ? <PackageFollowSmart id={x.package.id} /> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {data.sources.length > 0 ? (
        <section aria-labelledby="my-src" className="flex flex-col gap-3">
          <h2 id="my-src" className="ada-t-h3">
            {c.mySources}
          </h2>
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {data.sources.slice(0, compact ? 6 : 100).map((s) => (
              <li key={s.id}>
                <SourceTile source={s} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {data.topics.length + data.districts.length + data.categories.length > 0 ? (
        <section aria-labelledby="my-topics" className="flex flex-col gap-3">
          <h2 id="my-topics" className="ada-t-h3">
            {c.myTopics} · {c.myAreas}
          </h2>
          <ul className="flex flex-wrap gap-2">
            {data.topics.map((t) => (
              <Removable
                key={`t-${t.slug}`}
                href={t.path}
                label={t.name}
                onRemove={() => p.toggleFollow("topic", t.slug)}
                unfollow={c.unfollow}
              />
            ))}
            {data.districts.map((d) => (
              <Removable
                key={`d-${d.id}`}
                href={`/ilce/${d.id}`}
                label={d.name}
                onRemove={() => p.toggleFollow("district", d.id)}
                unfollow={c.unfollow}
              />
            ))}
            {data.categories.map((x) => (
              <Removable
                key={`c-${x.slug}`}
                href={`/${x.slug}`}
                label={x.name}
                onRemove={() => p.toggleFollow("category", x.slug)}
                unfollow={c.unfollow}
              />
            ))}
          </ul>
        </section>
      ) : null}

      {!compact ? (
        <div className="flex flex-wrap gap-2">
          <Link href="/icerik-magazasi" className={buttonClasses({ variant: "secondary" })}>
            {c.addMore}
          </Link>
          <Link href="/ilgi-alanlari" className={buttonClasses({ variant: "ghost" })}>
            {c.myPickInterests}
          </Link>
        </div>
      ) : null}
    </div>
  );
}

function Removable({
  href,
  label,
  onRemove,
  unfollow,
}: {
  href: string;
  label: string;
  onRemove: () => Promise<boolean>;
  unfollow: string;
}) {
  return (
    <li className="flex items-center gap-1 rounded-pill ada-card ps-4">
      <Link href={href} className="ada-t-label">
        {label}
      </Link>
      <button
        type="button"
        onClick={() => void onRemove()}
        aria-label={`${unfollow}: ${label}`}
        className="ada-t-label-sm inline-flex min-h-11 items-center rounded-pill px-3 text-text-2 hover:bg-bg-sunken"
      >
        {unfollow}
      </button>
    </li>
  );
}

/** Completes a partially followed package without needing the item list (the API knows it). */
function PackageFollowSmart({ id }: { id: string }) {
  const c = useCopy();
  const p = useProfile();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      size="sm"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          const { followPackage } = await import("./api");
          await followPackage(id);
          await p.reload();
        } finally {
          setBusy(false);
        }
      }}
    >
      {c.completePackage}
    </Button>
  );
}
