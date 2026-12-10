import { headers } from "next/headers";
import { redirect } from "next/navigation";
import CalendarApp from "@/components/CalendarApp";
import { LecturerSchedule } from "@/components/LecturerSchedule";
import { getActor } from "@/server/access";
import { getDb } from "@/server/db";
import { minimumPasswordLength } from "@/server/password-policy";

export default async function Page() {
  const actor = await getActor(await headers());
  if (!actor) redirect("/login");
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(new Date());
  if (actor.role === "lecturer" && actor.lecturer_id) {
    return <LecturerSchedule lecturerId={actor.lecturer_id} name={actor.name} today={today} />;
  }

  const db = getDb();
  const initialLocations = actor.role === "admin"
    ? await db.location.findMany({ select: { id: true, name: true, address: true, is_main: true }, orderBy: [{ is_main: "desc" }, { name: "asc" }] })
    : [];
  const locationName = actor.location_id
    ? (await db.location.findUnique({ where: { id: actor.location_id }, select: { name: true } }))?.name ?? null
    : null;
  return <CalendarApp role={actor.role} initialLocations={initialLocations} locationName={locationName}
    today={today} minPasswordLength={minimumPasswordLength()} />;
}
