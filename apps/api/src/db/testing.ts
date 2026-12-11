import { type AdaDb, createDb } from "./index";
import { initSchema } from "./push";

/** Fresh in-memory database with the full schema + FTS applied. Close it in afterAll. */
export async function createTestDb(): Promise<AdaDb> {
  const handle = createDb(":memory:");
  await initSchema(handle.sqlite);
  return handle;
}

export { seedDemo, seedTestData } from "./seed";
