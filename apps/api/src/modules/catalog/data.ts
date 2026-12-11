import { CATALOG_PACKAGE_ICONS, CategorySchema, FOLLOW_KINDS } from "@ada/shared";
import { z } from "zod";
import raw from "../../../data/catalog/packages.json";

const FollowRef = z.object({ kind: z.enum(FOLLOW_KINDS), ref: z.string().min(1).max(64) });
const Id = z.string().regex(/^[a-z0-9][a-z0-9-]{1,38}$/);

export const InterestDefSchema = z.object({
  id: Id,
  tr: z.string(),
  en: z.string(),
  icon: z.enum(CATALOG_PACKAGE_ICONS),
  follows: z.array(FollowRef).min(1),
});
export const PackageDefSchema = z.object({
  id: Id,
  tr: z.string(),
  en: z.string(),
  descriptionTr: z.string(),
  descriptionEn: z.string(),
  icon: z.enum(CATALOG_PACKAGE_ICONS),
  category: CategorySchema,
  featured: z.boolean(),
  sources: z.array(z.string()),
  topics: z.array(z.string()),
  categories: z.array(CategorySchema),
  districts: z.array(z.string()),
});
export const CatalogFileSchema = z.object({
  version: z.literal(1),
  note: z.string().optional(),
  featuredSources: z.array(z.string()),
  interests: z.array(InterestDefSchema).min(1),
  packages: z.array(PackageDefSchema).min(1),
});
export type InterestDef = z.infer<typeof InterestDefSchema>;
export type PackageDef = z.infer<typeof PackageDefSchema>;
export type CatalogFile = z.infer<typeof CatalogFileSchema>;

/** Parsed once at module load: a malformed editor file fails the boot (and the data test), never a request. */
export const catalogFile: CatalogFile = CatalogFileSchema.parse(raw);

/** Every follow a package creates, in a stable order (sources, topics, districts, categories). */
export function packageFollows(
  p: PackageDef,
): { kind: "source" | "topic" | "district" | "category"; ref: string }[] {
  return [
    ...p.sources.map((ref) => ({ kind: "source" as const, ref })),
    ...p.topics.map((ref) => ({ kind: "topic" as const, ref })),
    ...p.districts.map((ref) => ({ kind: "district" as const, ref })),
    ...p.categories.map((ref) => ({ kind: "category" as const, ref })),
  ];
}
