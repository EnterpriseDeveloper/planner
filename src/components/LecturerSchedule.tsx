import { LecturerCalendar } from "./LecturerCalendar";
import { lecturerAppointments } from "@/server/events";

export async function LecturerSchedule({ lecturerId, name, today }: { lecturerId: string; name: string; today: string }) {
  return <LecturerCalendar name={name} today={today} appointments={await lecturerAppointments(lecturerId)} />;
}
