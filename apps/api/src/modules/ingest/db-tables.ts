import { eq } from "drizzle-orm";
import type { AdaDb } from "../../db";
import { articleImages, articles, ingestRuns, sourceFeeds, sources } from "../../db/schema";

export { articleImages, articles, ingestRuns, sourceFeeds, sources };

export function feedsFor(db: AdaDb, sourceId: string) {
  return db.db.select().from(sourceFeeds).where(eq(sourceFeeds.sourceId, sourceId)).all();
}
