"use client";

import { useState } from "react";
import { LogOut } from "lucide-react";

export function SignOutButton({ ghost = false }: { ghost?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  async function signOut() {
    setBusy(true);
    setError(false);
    try {
      const response = await fetch("/api/auth/sign-out", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      if (!response.ok) throw new Error("Sign-out failed");
      window.location.replace("/login");
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" className={ghost ? "btn btn-ghost text-sm" : "btn btn-secondary text-sm"} disabled={busy} onClick={signOut}>
        {ghost && <LogOut size={18} />} Abmelden
      </button>
      {error && <span role="alert" className="text-sm text-error">Abmeldung fehlgeschlagen.</span>}
    </>
  );
}
