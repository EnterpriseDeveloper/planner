import "dotenv/config";
import { hashPassword } from "better-auth/crypto";
import { z } from "zod";
import { getDb } from "../src/server/db.ts";
import { minimumPasswordLength } from "../src/server/password-policy.ts";

const action = process.argv[2];
if (action !== "create" && action !== "revoke") {
  console.error("Use npm run auth:create-user or npm run auth:revoke-user.");
  process.exitCode = 1;
} else {
  let db: ReturnType<typeof getDb> | undefined;
  try {
    const email = z.email().max(254).parse(process.env.CALENDAR_USER_EMAIL?.trim().toLowerCase());
    const name = action === "create" ? z.string().trim().min(1).max(200).parse(process.env.CALENDAR_USER_NAME) : "";
    const minimumLength = minimumPasswordLength(process.env.CALENDAR_TARGET_ENV);
    const password = action === "create"
      ? z.string().min(minimumLength).max(128).parse(process.env.CALENDAR_USER_PASSWORD)
      : "";
    db = getDb();
    if (action === "create") {
      const hash = await hashPassword(password);
      await db.$transaction(async (transaction) => {
        const user = await transaction.user.create({ data: { email, name, emailVerified: true } });
        await transaction.account.create({
          data: { userId: user.id, accountId: user.id, providerId: "credential", password: hash },
        });
      });
      console.log("Staff account created.");
    } else {
      const result = await db.user.deleteMany({ where: { email } });
      console.log(result.count ? "Staff account and sessions removed." : "No matching staff account.");
    }
  } catch {
    console.error("Could not manage the staff account. Check the input, database and whether the account already exists.");
    process.exitCode = 1;
  } finally {
    await db?.$disconnect();
  }
}
