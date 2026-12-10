"use client";

import { type FormEvent, useEffect, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import styles from "@/app/login/login.module.css";

export function LoginForm() {
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const [error, setError] = useState("");
  const [passwordVisible, setPasswordVisible] = useState(false);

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
    <form method="post" className={styles.form} onSubmit={signIn}>
      <div className={styles.field}>
        <label htmlFor="email">E-Mail-Adresse</label>
        <input id="email" name="email" type="email" autoComplete="username" required maxLength={254} />
      </div>
      <div className={styles.field}>
        <label htmlFor="password">Passwort</label>
        <div className={styles.passwordField}>
          <input id="password" name="password" type={passwordVisible ? "text" : "password"}
            autoComplete="current-password" required maxLength={128} spellCheck={false} autoCapitalize="none" />
          <button type="button" className={styles.passwordToggle} aria-controls="password"
            aria-label={passwordVisible ? "Passwort ausblenden" : "Passwort anzeigen"}
            disabled={!ready}
            onClick={() => setPasswordVisible((visible) => !visible)}>
            {passwordVisible ? <EyeOff size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}
          </button>
        </div>
      </div>
      {error && <p role="alert" className={styles.error}>{error}</p>}
      <button type="submit" className={styles.submit} disabled={!ready || busy}>
        {busy ? "Anmeldung läuft …" : "Anmelden"}
      </button>
    </form>
  );
}
