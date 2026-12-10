import { hashPassword } from "better-auth/crypto";
import type { Prisma } from "../generated/prisma/client";
import { getDb } from "./db";
import { HttpError, json, readBody } from "./http";
import { minimumPasswordLength } from "./password-policy.ts";
import { partner } from "./validation";

export const staffFields = {
  id: true, name: true, email: true, location_id: true, is_active: true,
} satisfies Prisma.UserSelect;

export async function writeCredential(
  tx: Prisma.TransactionClient,
  data: { name: string; email: string; role: "lecturer" | "partner"; lecturer_id?: string; location_id?: string; is_active?: boolean },
  hash: string | undefined,
  existing?: string,
) {
  if (!existing && !hash) throw new HttpError(422, `Ein Passwort mit mindestens ${minimumPasswordLength()} Zeichen ist erforderlich.`);
  const match = await tx.user.findUnique({ where: { email: data.email }, select: { id: true } });
  if (match && match.id !== existing) throw new HttpError(409, "Diese E-Mail-Adresse ist bereits vergeben.");
  const user = existing
    ? await tx.user.update({ where: { id: existing, role: data.role }, data: { ...data, session_revision: { increment: 1 } }, select: staffFields })
    : await tx.user.create({ data: { ...data, emailVerified: true }, select: staffFields });
  if (hash) {
    await tx.account.upsert({
      where: { providerId_accountId: { providerId: "credential", accountId: user.id } },
      create: { userId: user.id, accountId: user.id, providerId: "credential", password: hash },
      update: { password: hash },
    });
  }
  if (existing) await tx.session.deleteMany({ where: { userId: user.id } });
  return user;
}

export async function handlePartners(request: Request, id?: string) {
  const db = getDb();
  const where = { role: "partner" as const };
  if (request.method === "GET") return json(id
    ? await db.user.findUniqueOrThrow({ where: { id, ...where }, select: staffFields })
    : await db.user.findMany({ where, select: staffFields, orderBy: { name: "asc" } }));
  if (request.method === "DELETE" && id) {
    await db.user.delete({ where: { id, ...where } });
    return json({ message: "Partner gelöscht" });
  }
  if ((request.method === "POST" && !id) || (request.method === "PUT" && id)) {
    const { password, ...data } = id
      ? await readBody(request, partner.partial())
      : await readBody(request, partner);
    const hash = password ? await hashPassword(password) : undefined;
    const user = await db.$transaction(async (tx) => {
      const current = id
        ? await tx.user.findUniqueOrThrow({ where: { id, ...where }, select: staffFields })
        : undefined;
      const merged = partner.omit({ password: true }).parse({ ...current, ...data });
      return writeCredential(tx, { ...merged, ...where }, hash, id);
    });
    return json(user, id ? 200 : 201);
  }
  throw new HttpError(405, "Methode nicht erlaubt");
}
