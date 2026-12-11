import {
  CATEGORIES,
  type CatalogPackage,
  type CatalogPackageDetail,
  type CatalogSearchResult,
  type CatalogSource,
  type CatalogSourceList,
  type CatalogSourceQuery,
  type CatalogSuggestions,
  type Follow,
  type FollowPackageResult,
  foldTr,
  type InterestChip,
  isCategorySlug,
  MAIN_DISTRICTS,
  type MyAda,
  type OnboardingInput,
  type OnboardingResult,
} from "@ada/shared";
import { AppError, errors } from "../../lib/errors";
import type { FeedEnv } from "../feed/ctx";
import { publicSource, SOURCE_SELECT, type SourceRow, since7 } from "../feed/mapper";
import {
  addFollow,
  type Deps,
  type DeviceRow,
  listFollows,
  listMutes,
  patchPrefs,
  removeFollow,
} from "../profile/service";
import { catalogFile, type PackageDef, packageFollows } from "./data";

type FollowKind = Follow["kind"];
type Ref = { kind: FollowKind; ref: string };
type Row = SourceRow & { n7: number };
const tr = (e: FeedEnv) => e.locale === "tr";
const featuredIndex = new Map(catalogFile.featuredSources.map((id, i) => [id, i]));

// ---------------------------------------------------------------------------------------------------------
// readers (all public, cacheable)
// ---------------------------------------------------------------------------------------------------------

interface TopicRow {
  slug: string;
  kind: "place" | "theme" | "org" | "person";
  name_tr: string;
  name_en: string;
  aliases: string | null;
}

export class Catalog {
  constructor(
    private readonly db: Deps["db"],
    private readonly e: FeedEnv,
  ) {}

  private rows(): Row[] {
    return this.db.sqlite
      .prepare(`${SOURCE_SELECT} WHERE enabled = 1 AND status NOT IN ('taken_down','blocked')`)
      .all(since7(this.e)) as Row[];
  }

  private followerCounts(kind: FollowKind): Map<string, number> {
    const r = this.db.sqlite
      .prepare("SELECT ref, count(*) AS n FROM follows WHERE kind = ? GROUP BY ref")
      .all(kind) as { ref: string; n: number }[];
    return new Map(r.map((x) => [x.ref, x.n]));
  }

  private topicRows(): Map<string, TopicRow> {
    const r = this.db.sqlite
      .prepare("SELECT slug, kind, name_tr, name_en, aliases FROM topics")
      .all() as TopicRow[];
    return new Map(r.map((t) => [t.slug, t]));
  }

  private topicName(t: TopicRow): string {
    return tr(this.e) ? t.name_tr : t.name_en;
  }

  /** All visible publishers as store tiles. */
  sourceTiles(): CatalogSource[] {
    const followers = this.followerCounts("source");
    const pkgOf = new Map<string, string[]>();
    for (const p of catalogFile.packages)
      for (const s of p.sources) pkgOf.set(s, [...(pkgOf.get(s) ?? []), p.id]);
    return this.rows().map((s) => {
      const pub = publicSource(this.e, s);
      return {
        id: pub.id,
        name: pub.name,
        shortName: pub.shortName,
        region: pub.region,
        lang: pub.lang,
        kind: pub.kind,
        homepage: pub.homepage,
        logoUrl: pub.logoUrl,
        defaultCategory: pub.defaultCategory,
        linkOnly: pub.linkOnly,
        lastItemAt: pub.lastItemAt,
        articleCount7d: pub.articleCount7d,
        path: `/kaynak/${pub.id}`,
        followerCount: followers.get(pub.id) ?? 0,
        suggested: featuredIndex.has(pub.id),
        packageIds: pkgOf.get(pub.id) ?? [],
      } as CatalogSource;
    });
  }

  sources(q: CatalogSourceQuery): CatalogSourceList {
    let items = this.sourceTiles();
    const categories = CATEGORIES.map((c) => ({
      slug: c.slug,
      count: items.filter((s) => s.defaultCategory === c.slug).length,
    })).filter((c) => c.count > 0);
    if (q.region) items = items.filter((s) => s.region === q.region);
    if (q.category) items = items.filter((s) => s.defaultCategory === q.category);
    if (q.lang) items = items.filter((s) => s.lang === q.lang);
    if (q.q) {
      const needle = foldTr(q.q);
      items = items.filter((s) =>
        foldTr(`${s.name} ${s.shortName} ${s.id} ${hostOf(s.homepage)}`).includes(needle),
      );
    }
    const byName = (a: CatalogSource, b: CatalogSource) => a.name.localeCompare(b.name, "tr");
    const cmp: Record<CatalogSourceQuery["sort"], (a: CatalogSource, b: CatalogSource) => number> = {
      suggested: (a, b) =>
        (featuredIndex.get(a.id) ?? 999) - (featuredIndex.get(b.id) ?? 999) ||
        b.followerCount - a.followerCount ||
        (b.articleCount7d ?? 0) - (a.articleCount7d ?? 0) ||
        byName(a, b),
      popular: (a, b) =>
        b.followerCount - a.followerCount ||
        (b.articleCount7d ?? 0) - (a.articleCount7d ?? 0) ||
        byName(a, b),
      recent: (a, b) => (b.lastItemAt ?? "").localeCompare(a.lastItemAt ?? "") || byName(a, b),
      name: byName,
    };
    items.sort(cmp[q.sort]);
    return { items: items.slice(0, q.limit), total: items.length, categories };
  }

  /** Package definition with refs resolved against the live registry (unknown/disabled refs are dropped). */
  private resolve(p: PackageDef, tiles: Map<string, CatalogSource>, topics: Map<string, TopicRow>) {
    const sources = p.sources.flatMap((id) => {
      const s = tiles.get(id);
      return s ? [s] : [];
    });
    const tps = p.topics.flatMap((slug) => {
      const t = topics.get(slug);
      return t ? [t] : [];
    });
    return { sources, topics: tps };
  }

  private card(
    p: PackageDef,
    r: ReturnType<Catalog["resolve"]>,
    pkgFollowers: Map<string, number>,
    follows: Ref[],
  ): CatalogPackage {
    return {
      id: p.id,
      name: tr(this.e) ? p.tr : p.en,
      description: tr(this.e) ? p.descriptionTr : p.descriptionEn,
      icon: p.icon,
      category: p.category,
      featured: p.featured,
      path: `/icerik-magazasi/paket/${p.id}`,
      sourcePreview: r.sources.slice(0, 5).map(sourceRef),
      counts: {
        sources: r.sources.length,
        topics: r.topics.length,
        districts: p.districts.length,
        categories: p.categories.length,
      },
      followerCount: pkgFollowers.get(p.id) ?? 0,
      follows,
    };
  }

  /** Devices that follow every item of the package (a package has no stored identity: it is a bundle of follows). */
  private packageFollowers(
    defs: PackageDef[],
    tiles: Map<string, CatalogSource>,
    topics: Map<string, TopicRow>,
  ) {
    const out = new Map<string, number>();
    const stmt = this.db.sqlite.prepare("SELECT device_id, kind, ref FROM follows");
    const per = new Map<string, Set<string>>();
    for (const r of stmt.all() as { device_id: string; kind: string; ref: string }[]) {
      let set = per.get(r.device_id);
      if (!set) {
        set = new Set();
        per.set(r.device_id, set);
      }
      set.add(`${r.kind}:${r.ref}`);
    }
    for (const p of defs) {
      const items = this.liveFollows(p, tiles, topics).map((f) => `${f.kind}:${f.ref}`);
      if (items.length === 0) continue;
      let n = 0;
      for (const set of per.values()) if (items.every((i) => set.has(i))) n++;
      out.set(p.id, n);
    }
    return out;
  }

  liveFollows(p: PackageDef, tiles: Map<string, CatalogSource>, topics: Map<string, TopicRow>): Ref[] {
    return packageFollows(p).filter((f) =>
      f.kind === "source" ? tiles.has(f.ref) : f.kind === "topic" ? topics.has(f.ref) : true,
    );
  }

  private ctx() {
    const tiles = new Map(this.sourceTiles().map((s) => [s.id, s]));
    return { tiles, topics: this.topicRows() };
  }

  packages(): CatalogPackage[] {
    const { tiles, topics } = this.ctx();
    const defs = catalogFile.packages;
    const pf = this.packageFollowers(defs, tiles, topics);
    return defs.map((p) =>
      this.card(p, this.resolve(p, tiles, topics), pf, this.liveFollows(p, tiles, topics)),
    );
  }

  packageDef(id: string): PackageDef {
    const p = catalogFile.packages.find((x) => x.id === id);
    if (!p) throw errors.notFound(`Unknown package: ${id}`);
    return p;
  }

  packageDetail(id: string): CatalogPackageDetail {
    const p = this.packageDef(id);
    const { tiles, topics } = this.ctx();
    const r = this.resolve(p, tiles, topics);
    const pf = this.packageFollowers([p], tiles, topics);
    return {
      ...this.card(p, r, pf, this.liveFollows(p, tiles, topics)),
      sources: r.sources.map(sourceRef),
      topics: r.topics.map((t) => ({ slug: t.slug, name: this.topicName(t), path: `/konu/${t.slug}` })),
      districts: p.districts.map((d) => ({ id: d, name: districtName(this.e, d) })),
      categories: p.categories.map((c) => ({ slug: c, name: categoryName(this.e, c) })),
    };
  }

  search(q: string, limit: number): CatalogSearchResult {
    const needle = foldTr(q);
    const { tiles, topics } = this.ctx();
    const rank = (hay: string[]): number => {
      let best = 99;
      for (const h of hay.map(foldTr)) {
        if (h === needle) best = Math.min(best, 0);
        else if (h.startsWith(needle)) best = Math.min(best, 1);
        else if (h.split(/[\s-]+/).some((w) => w.startsWith(needle))) best = Math.min(best, 2);
        else if (h.includes(needle)) best = Math.min(best, 3);
      }
      return best;
    };
    const pick = <T>(xs: T[], hay: (x: T) => string[], tie: (a: T, b: T) => number): T[] =>
      xs
        .map((x) => ({ x, r: rank(hay(x)) }))
        .filter((x) => x.r < 99)
        .sort((a, b) => a.r - b.r || tie(a.x, b.x))
        .slice(0, limit)
        .map((x) => x.x);
    const sources = pick(
      [...tiles.values()],
      (s) => [s.name, s.shortName, s.id, hostOf(s.homepage)],
      (a, b) => b.followerCount - a.followerCount || a.name.localeCompare(b.name, "tr"),
    );
    const tps = pick(
      [...topics.values()],
      (t) => [t.name_tr, t.name_en, t.slug, ...(t.aliases ? (JSON.parse(t.aliases) as string[]) : [])],
      (a, b) => a.slug.localeCompare(b.slug),
    ).map((t) => ({ slug: t.slug, name: this.topicName(t), path: `/konu/${t.slug}`, kind: t.kind }));
    const pf = this.packageFollowers(catalogFile.packages, tiles, topics);
    const pkgs = pick(
      catalogFile.packages,
      (p) => [
        p.tr,
        p.en,
        p.id,
        p.descriptionTr,
        p.descriptionEn,
        ...p.topics.flatMap((slug) => {
          const t = topics.get(slug);
          return t ? [t.slug, t.name_tr, t.name_en] : [slug];
        }),
        ...p.sources.map((id) => tiles.get(id)?.name ?? id),
      ],
      (a, b) => Number(b.featured) - Number(a.featured),
    ).map((p) => this.card(p, this.resolve(p, tiles, topics), pf, this.liveFollows(p, tiles, topics)));
    return { q, sources, topics: tps, packages: pkgs };
  }

  interests(): InterestChip[] {
    return catalogFile.interests.map((i) => ({
      id: i.id,
      name: tr(this.e) ? i.tr : i.en,
      icon: i.icon,
      follows: i.follows,
    }));
  }

  /**
   * Cold start: no device needed. Packages are ranked by overlap with the chosen interests (+district), the
   * rest follow the editors' order. Sources come from those packages first, then the editor-suggested list.
   */
  suggestions(opts: { region: string; district?: string; interests: string[] }): CatalogSuggestions {
    const chosen = catalogFile.interests.filter((i) => opts.interests.includes(i.id));
    const wanted = new Set(chosen.flatMap((i) => i.follows.map((f) => `${f.kind}:${f.ref}`)));
    const district =
      opts.district && MAIN_DISTRICTS.some((d) => d.id === opts.district) ? opts.district : undefined;
    if (district) wanted.add(`district:${district}`);
    const coldStart = wanted.size === 0;
    const { tiles, topics } = this.ctx();
    const pf = this.packageFollowers(catalogFile.packages, tiles, topics);
    const scored = catalogFile.packages.map((p, order) => {
      const items = packageFollows(p);
      const hits = items.filter((f) => wanted.has(`${f.kind}:${f.ref}`)).length;
      const districtHit = district && p.districts.includes(district) ? 3 : 0;
      return { p, order, score: hits + districtHit + (p.featured ? 0.25 : 0) };
    });
    scored.sort((a, b) => b.score - a.score || a.order - b.order);
    const top = (coldStart ? scored.filter((s) => s.p.featured) : scored.filter((s) => s.score >= 1)).slice(
      0,
      6,
    );
    const packages = top.map((s) =>
      this.card(s.p, this.resolve(s.p, tiles, topics), pf, this.liveFollows(s.p, tiles, topics)),
    );
    const ids: string[] = [];
    for (const s of top) for (const id of s.p.sources) if (!ids.includes(id)) ids.push(id);
    for (const id of catalogFile.featuredSources) if (!ids.includes(id)) ids.push(id);
    const sources = ids
      .flatMap((id) => (tiles.has(id) ? [tiles.get(id) as CatalogSource] : []))
      .filter((s) => (opts.region === "kktc" ? true : s.region === opts.region))
      .slice(0, 12);
    return {
      interests: this.interests(),
      districts: MAIN_DISTRICTS.map((d) => ({ id: d.id, name: tr(this.e) ? d.tr : d.en })),
      packages,
      sources,
      coldStart,
    };
  }

  /** "Benim Ada'm": the device's follows resolved for display. */
  me(deps: Deps, deviceId: string): MyAda {
    const follows = listFollows(deps, deviceId);
    const mutes = listMutes(deps, deviceId);
    const { tiles, topics } = this.ctx();
    const has = new Set(follows.map((f) => `${f.kind}:${f.ref}`));
    const pf = this.packageFollowers(catalogFile.packages, tiles, topics);
    const packages = catalogFile.packages
      .flatMap((p) => {
        const live = this.liveFollows(p, tiles, topics);
        const followed = live.filter((f) => has.has(`${f.kind}:${f.ref}`)).length;
        if (followed === 0 || live.length === 0) return [];
        return [
          {
            package: this.card(p, this.resolve(p, tiles, topics), pf, this.liveFollows(p, tiles, topics)),
            followed,
            total: live.length,
            complete: followed === live.length,
          },
        ];
      })
      .sort((a, b) => Number(b.complete) - Number(a.complete) || b.followed / b.total - a.followed / a.total);
    return {
      sources: follows.flatMap((f) =>
        f.kind === "source" && tiles.has(f.ref) ? [tiles.get(f.ref) as CatalogSource] : [],
      ),
      topics: follows.flatMap((f) => {
        const t = f.kind === "topic" ? topics.get(f.ref) : undefined;
        return t ? [{ slug: t.slug, name: this.topicName(t), path: `/konu/${t.slug}` }] : [];
      }),
      districts: follows.flatMap((f) =>
        f.kind === "district" ? [{ id: f.ref, name: districtName(this.e, f.ref) }] : [],
      ),
      categories: follows.flatMap((f) =>
        f.kind === "category" && isCategorySlug(f.ref)
          ? [{ slug: f.ref, name: categoryName(this.e, f.ref) }]
          : [],
      ),
      packages,
      mutes,
      followCount: follows.length,
    };
  }
}

// ---------------------------------------------------------------------------------------------------------
// writers (device-scoped; reuse profile follows, mutes always win)
// ---------------------------------------------------------------------------------------------------------

/** Follows `items` for the device. A muted source/topic is skipped (never silently un-muted). */
export function followMany(
  deps: Deps,
  deviceId: string,
  items: Ref[],
): {
  added: Ref[];
  alreadyFollowing: number;
  skipped: (Ref & { reason: "muted" | "limit" })[];
  totalFollows: number;
} {
  const mutes = new Set(listMutes(deps, deviceId).map((m) => `${m.kind}:${m.ref}`));
  const have = new Set(listFollows(deps, deviceId).map((f) => `${f.kind}:${f.ref}`));
  const added: Ref[] = [];
  const skipped: (Ref & { reason: "muted" | "limit" })[] = [];
  let already = 0;
  const run = deps.db.sqlite.transaction(() => {
    for (const it of items) {
      const key = `${it.kind}:${it.ref}`;
      if (have.has(key)) {
        already++;
        continue;
      }
      if (mutes.has(key)) {
        skipped.push({ ...it, reason: "muted" });
        continue;
      }
      try {
        addFollow(deps, deviceId, it.kind, it.ref);
        have.add(key);
        added.push(it);
      } catch (err) {
        if (err instanceof AppError && err.code === "conflict") skipped.push({ ...it, reason: "limit" });
        else if (err instanceof AppError && err.code === "not_found") continue;
        else throw err;
      }
    }
  });
  run();
  return { added, alreadyFollowing: already, skipped, totalFollows: have.size };
}

export function followPackage(deps: Deps, cat: Catalog, deviceId: string, id: string): FollowPackageResult {
  const detail = cat.packageDetail(id);
  const r = followMany(deps, deviceId, detail.follows);
  return { packageId: id, ...r };
}

/** Removes the package's follows. Items another followed package still needs stay followed. */
export function unfollowPackage(deps: Deps, cat: Catalog, deviceId: string, id: string): { removed: number } {
  const detail = cat.packageDetail(id);
  const have = new Set(listFollows(deps, deviceId).map((f) => `${f.kind}:${f.ref}`));
  const others = catalogFile.packages
    .filter((p) => p.id !== id)
    .filter((p) => {
      const items = packageFollows(p);
      return items.length > 0 && items.every((f) => have.has(`${f.kind}:${f.ref}`));
    });
  const keep = new Set(others.flatMap((p) => packageFollows(p).map((f) => `${f.kind}:${f.ref}`)));
  let removed = 0;
  for (const f of detail.follows) {
    if (keep.has(`${f.kind}:${f.ref}`) || !have.has(`${f.kind}:${f.ref}`)) continue;
    removeFollow(deps, deviceId, f.kind, f.ref);
    removed++;
  }
  return { removed };
}

export function applyOnboarding(
  deps: Deps,
  cat: Catalog,
  device: DeviceRow,
  input: OnboardingInput,
): OnboardingResult {
  const items: Ref[] = [];
  for (const id of input.interests) {
    const chip = catalogFile.interests.find((i) => i.id === id);
    if (!chip) throw errors.notFound(`Unknown interest: ${id}`);
    items.push(...chip.follows);
  }
  for (const pid of input.packageIds) items.push(...cat.packageDetail(pid).follows);
  if (input.district) {
    if (!MAIN_DISTRICTS.some((d) => d.id === input.district))
      throw errors.notFound(`Unknown district: ${input.district}`);
    items.push({ kind: "district", ref: input.district });
    patchPrefs(deps, device, { district: input.district as never });
  }
  const seen = new Set<string>();
  const unique = items.filter((i) => !seen.has(`${i.kind}:${i.ref}`) && seen.add(`${i.kind}:${i.ref}`));
  const r = followMany(deps, device.id, unique);
  return { added: r.added, skipped: r.skipped, totalFollows: r.totalFollows };
}

// ---------------------------------------------------------------------------------------------------------

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}
function sourceRef(s: CatalogSource) {
  return { id: s.id, name: s.name, shortName: s.shortName, logoUrl: s.logoUrl, path: s.path };
}
function districtName(e: FeedEnv, id: string): string {
  const d = MAIN_DISTRICTS.find((x) => x.id === id);
  return d ? (tr(e) ? d.tr : d.en) : id;
}
function categoryName(e: FeedEnv, slug: string): string {
  const c = CATEGORIES.find((x) => x.slug === slug);
  return c ? (tr(e) ? c.tr : c.en) : slug;
}
