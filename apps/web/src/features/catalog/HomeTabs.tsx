"use client";
import { useQuery } from "@tanstack/react-query";
import dynamic from "next/dynamic";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/Tabs";
import { Link } from "@/i18n/navigation";
import { getBrowserApi } from "@/lib/api/client";
import { DensityToggle } from "../home/DensityToggle";
import { FeedFilterButton, type FeedFilterValue, isFiltered, NO_FILTER } from "../home/FeedFilter";
import {
  buildTopicTabs,
  isTopicValue,
  LAST_TAB_KEY,
  resolveHomeTab,
  TAB_ALL,
  TAB_FEATURED,
  TAB_FOR_YOU,
  TAB_MINE,
  topicSlugOf,
} from "../home/home-tabs";
import { TopicDrawer } from "../home/TopicDrawer";
import { useHomeCopy } from "../home/use-copy";
import { useProfile } from "../profile/ProfileProvider";
import { useCopy } from "./useCopy";

// The secondary views are code-split: the server-rendered editorial tab is all a first visit needs, so their
// code (and the API schemas the personal views pull in) loads when a tab is first opened (docs/PERFORMANCE.md).
const FilteredFeed = dynamic(() => import("../home/FilteredFeed"), { ssr: false });
const TopicFeed = dynamic(() => import("../home/TopicFeed"), { ssr: false });
const ForYouFeed = dynamic(() => import("./ForYouFeed").then((m) => m.ForYouFeed), { ssr: false });
const MyAdaView = dynamic(() => import("./MyAdaView").then((m) => m.MyAdaView), { ssr: false });

/**
 * Home view switch: Öne çıkanlar (server-rendered, ISR, the default and what crawlers see) | Tümü | Sana özel |
 * the topics you follow | Benim Ada'm. Every panel except the first mounts lazily on first selection, so nothing
 * personal touches SSR or hydration. The last chosen tab is remembered on this device and restored after hydration.
 */
export function HomeTabs({ children }: { children: ReactNode }) {
  const c = useCopy();
  const h = useHomeCopy();
  const profile = useProfile();
  const [tab, setTab] = useState(TAB_FEATURED);
  const [filter, setFilter] = useState<FeedFilterValue>(NO_FILTER);
  const filtered = isFiltered(filter);
  const [seen, setSeen] = useState<Set<string>>(() => new Set([TAB_FEATURED]));
  const touched = useRef(false);
  const restored = useRef(false);

  const followedSlugs = useMemo(
    () => (profile.profile?.follows ?? []).filter((f) => f.kind === "topic").map((f) => f.ref),
    [profile.profile],
  );
  // Names for the topic tabs: one cached request, only for readers who follow a topic.
  const topics = useQuery({
    queryKey: ["topics"],
    queryFn: () => getBrowserApi().topics(),
    staleTime: 300_000,
    enabled: followedSlugs.length > 0,
  });
  const topicTabs = useMemo(() => {
    const names = new Map((topics.data?.items ?? []).map((t) => [t.slug, t.name]));
    return buildTopicTabs(
      followedSlugs.filter((s) => names.has(s)).map((s) => ({ slug: s, name: names.get(s) ?? s })),
    );
  }, [followedSlugs, topics.data]);

  const change = (v: string) => {
    touched.current = true;
    setTab(v);
    setSeen((s) => new Set(s).add(v));
  };
  // Restore once the profile (follows) and, for a topic tab, the topic names are known.
  // biome-ignore lint/correctness/useExhaustiveDependencies: one restore per page view
  useEffect(() => {
    if (restored.current || !profile.ready) return;
    let saved: string | null = null;
    try {
      saved = localStorage.getItem(LAST_TAB_KEY);
    } catch {
      /* storage blocked: stay on the default tab */
    }
    if (saved && isTopicValue(saved) && followedSlugs.length > 0 && !topics.data) return; // names still loading
    restored.current = true;
    if (!saved || touched.current) return;
    const next = resolveHomeTab(saved, topicTabs);
    if (next !== TAB_FEATURED) {
      setTab(next);
      setSeen((s) => new Set(s).add(next));
    }
  }, [profile.ready, topics.data, topicTabs]);
  // The selected tab may sit off-screen in the sideways strip (picked in the menu, or restored): bring it into view.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs on tab changes
  useEffect(() => {
    const el = document.querySelector<HTMLElement>('[role="tab"][data-state="active"]');
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    el?.scrollIntoView({ inline: "nearest", block: "nearest", behavior: calm ? "auto" : "smooth" });
  }, [tab, topicTabs.length]);
  useEffect(() => {
    if (!restored.current) return;
    try {
      localStorage.setItem(LAST_TAB_KEY, tab);
    } catch {
      /* ignore */
    }
  }, [tab]);

  return (
    <Tabs value={tab} onValueChange={change} className="flex flex-col gap-4 md:gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="-ms-2 flex min-w-0 max-w-full flex-1 items-center gap-1">
          <TopicDrawer onSelectTab={change} />
          <TabsList aria-label={c.tabsLabel} className="min-w-0 flex-1">
            <TabsTrigger value={TAB_FEATURED}>{h.tabFeatured}</TabsTrigger>
            <TabsTrigger value={TAB_ALL} className="ada-hide-easy">
              {h.tabAll}
            </TabsTrigger>
            <TabsTrigger value={TAB_FOR_YOU}>{c.tabForYou}</TabsTrigger>
            {topicTabs
              .filter((t) => t.topic)
              .map((t) => (
                <TabsTrigger key={t.value} value={t.value} className="ada-hide-easy">
                  {t.label}
                </TabsTrigger>
              ))}
            <TabsTrigger value={TAB_MINE} className="ada-hide-easy">
              {c.tabMine}
            </TabsTrigger>
          </TabsList>
        </div>
        {tab === TAB_FEATURED ? (
          <div className="ada-hide-easy flex flex-wrap items-center gap-3 max-md:w-full max-md:justify-between md:ms-auto">
            <DensityToggle />
            <FeedFilterButton value={filter} onChange={setFilter} />
          </div>
        ) : null}
      </div>
      <TabsContent
        value={TAB_FEATURED}
        forceMount
        hidden={tab !== TAB_FEATURED}
        className="flex flex-col gap-8 md:gap-10"
      >
        {/* server-rendered editorial home stays in the DOM (crawlers, no layout shift); a filter swaps the view */}
        <div hidden={filtered} className="flex flex-col gap-8 md:gap-10">
          {children}
        </div>
        {filtered ? <FilteredFeed filter={filter} /> : null}
      </TabsContent>
      <TabsContent value={TAB_ALL} className="flex flex-col gap-4">
        {seen.has(TAB_ALL) ? <FilteredFeed filter={NO_FILTER} /> : null}
      </TabsContent>
      <TabsContent value={TAB_FOR_YOU} className="flex flex-col gap-4">
        {seen.has(TAB_FOR_YOU) ? <ForYouFeed /> : null}
      </TabsContent>
      {topicTabs
        .filter((t) => t.topic)
        .map((t) => (
          <TabsContent key={t.value} value={t.value} className="flex flex-col gap-4">
            {seen.has(t.value) && isTopicValue(t.value) ? <TopicFeed slug={topicSlugOf(t.value)} /> : null}
          </TabsContent>
        ))}
      <TabsContent value={TAB_MINE} className="flex flex-col gap-4">
        {seen.has(TAB_MINE) ? (
          <>
            <MyAdaView compact />
            <Link
              href="/benim-adam"
              className="ada-t-label self-start text-brand-soft-text underline underline-offset-4"
            >
              {c.mineManage}
            </Link>
          </>
        ) : null}
      </TabsContent>
    </Tabs>
  );
}
