"use client";

import { type FormEvent, useState } from "react";

export function LoginForm() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;

    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/auth/sign-in/email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: fields.get("email"), password: fields.get("password") }),
      });
      if (response.ok) {
        window.location.replace("/");
        return;
      }
      if (response.status === 429) setError("Zu viele Anmeldeversuche. Bitte später erneut versuchen.");
      else if (response.status >= 500) setError("Die Anmeldung ist vorübergehend nicht verfügbar.");
      else setError("E-Mail-Adresse oder Passwort ist ungültig.");
    } catch {
      setError("Die Anmeldung ist vorübergehend nicht verfügbar.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form method="post" className="space-y-4" onSubmit={signIn}>
      <div>
        <label className="form-label" htmlFor="email">E-Mail-Adresse</label>
        <input id="email" name="email" type="email" autoComplete="username" required maxLength={254} className="form-input" />
      </div>
      <div>
        <label className="form-label" htmlFor="password">Passwort</label>
        <input id="password" name="password" type="password" autoComplete="current-password" required maxLength={128} className="form-input" />
      </div>
      {error && <p role="alert" className="text-sm text-error">{error}</p>}
      <button type="submit" className="btn btn-primary w-full" disabled={busy}>
        {busy ? "Anmeldung läuft …" : "Anmelden"}
      </button>
    </form>
  );
}
