import { headers } from "next/headers";
import { redirect } from "next/navigation";
import CalendarApp from "@/components/CalendarApp";
import { getSession } from "@/server/auth";

export default async function Page() {
  if (!await getSession(await headers())) redirect("/login");
  return <CalendarApp />;
}
