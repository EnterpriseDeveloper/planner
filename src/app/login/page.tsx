import { headers } from "next/headers";
import Image from "next/image";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/LoginForm";
import { getActor } from "@/server/access";
import styles from "./login.module.css";

export default async function LoginPage() {
  if (await getActor(await headers())) redirect("/");

  return (
    <main className={styles.page}>
      <section className={styles.card} aria-labelledby="login-title">
        <div className={styles.brand}>
          <Image
            src="/bak-logo.png"
            alt="Bildungsakademie Kiel"
            width={530}
            height={730}
            loading="eager"
            sizes="(max-width: 679px) 118px, 224px"
            className={styles.logo}
          />
        </div>
        <div className={styles.content}>
          <header className={styles.header}>
            <h1 id="login-title">Terminkalender</h1>
            <p>Melden Sie sich mit Ihrem Benutzerkonto an.</p>
          </header>
          <LoginForm />
        </div>
      </section>
    </main>
  );
}
