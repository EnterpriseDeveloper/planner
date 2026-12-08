import "dotenv/config";
import { loadMongoExport, collections } from "./mongo-export.ts";
import { getDb } from "../src/server/db.ts";

const [directory, mode = "--check", ...extra] = process.argv.slice(2);
if (!directory || extra.length || !["--check", "--dry-run", "--apply"].includes(mode)) {
  console.error("Usage: npm run db:import-mongodb -- <export-directory> [--check | --dry-run | --apply]");
  process.exitCode = 1;
} else {
  let db: ReturnType<typeof getDb> | undefined;
  try {
    const data = await loadMongoExport(directory);
    console.log("Validated documents:", ...collections.map((entity) => entity + "=" + data[entity].length));
    if (mode !== "--check") {
      const target = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
      if (!target) throw new Error("Set DATABASE_URL or DATABASE_URL_UNPOOLED for the PostgreSQL target.");
      process.env.DATABASE_URL = target;
      db = getDb();
      const dryRun = new Error("Successful dry run");
      try {
        await db.$transaction(async (transaction) => {
          // Batches keep statements within PostgreSQL's parameter limit.
          async function insert<T>(rows: T[], write: (data: T[]) => Promise<{ count: number }>) {
            for (let offset = 0; offset < rows.length; offset += 500) {
              const batch = rows.slice(offset, offset + 500);
              const result = await write(batch);
              if (result.count !== batch.length) throw new Error("Could not verify the inserted row count");
            }
          }
          await insert(data.locations, (rows) => transaction.location.createMany({ data: rows }));
          await insert(data.rooms, (rows) => transaction.room.createMany({ data: rows }));
          await insert(data.lecturers, (rows) => transaction.lecturer.createMany({ data: rows }));
          await insert(data.participants, (rows) => transaction.participant.createMany({ data: rows }));
          await insert(data.programs, (rows) => transaction.program.createMany({ data: rows }));
          await insert(data.calendars, (rows) => transaction.calendar.createMany({ data: rows }));
          await insert(data.events, (rows) => transaction.event.createMany({ data: rows }));
          if (mode === "--dry-run") throw dryRun;
        }, { timeout: 120_000 });
        console.log("Import committed.");
      } catch (error) {
        if (error !== dryRun) {
          const code = error && typeof error === "object" && "code" in error ? " (" + error.code + ")" : "";
          throw new Error("Import rolled back" + code + ". Check the target schema, existing UUIDs and appointment conflicts.");
        }
        console.log("Dry run succeeded. All changes were rolled back.");
      }
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : "MongoDB import failed");
    process.exitCode = 1;
  } finally {
    await db?.$disconnect();
  }
}
