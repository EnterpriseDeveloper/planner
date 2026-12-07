import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/LoginForm";
import { getSession } from "@/server/auth";

export default async function LoginPage() {
  if (await getSession(await headers())) redirect("/");

  return (
    <main className="min-h-screen flex items-center justify-center bg-background px-5 py-12">
      <section className="w-full max-w-sm rounded-2xl border border-border bg-surface p-8 shadow-sm" aria-labelledby="login-title">
        <p className="mb-2 text-sm text-muted-foreground">Bildungsakademie Kiel</p>
        <h1 id="login-title" className="mb-6 font-heading text-2xl font-bold">Terminkalender</h1>
        <LoginForm />
      </section>
    </main>
  );
}
