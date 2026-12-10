import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { getDb } from "./db";
import { HttpError } from "./http";
import { minimumPasswordLength } from "./password-policy.ts";

function asOrigin(value: string) {
  const url = new URL(value);
  const localHttp = url.protocol === "http:" &&
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if ((url.protocol !== "https:" && !localHttp) ||
      url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
    throw new Error("BETTER_AUTH_URL must be an HTTPS origin or a loopback HTTP origin");
  }
  return url.origin;
}

function allowedOrigins() {
  const configured = process.env.BETTER_AUTH_URL;
  const isProduction = process.env.VERCEL_ENV === "production";
  const hosts = [
    isProduction ? process.env.VERCEL_PROJECT_PRODUCTION_URL : process.env.VERCEL_BRANCH_URL,
    process.env.VERCEL_URL,
  ];
  const origins = [
    ...(configured ? [asOrigin(configured)] : []),
    ...hosts.filter((host): host is string => Boolean(host)).map((host) => asOrigin("https://" + host)),
  ];
  if (!origins.length) throw new Error("Set BETTER_AUTH_URL to the application's origin");
  return [...new Set(origins)];
}

function createAuth() {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret || secret.length < 32) throw new Error("Set a random BETTER_AUTH_SECRET of at least 32 characters");

  const origins = allowedOrigins();
  const baseURL = origins[0];
  if (process.env.VERCEL === "1" && !baseURL.startsWith("https:")) {
    throw new Error("Vercel authentication requires an HTTPS origin");
  }
  return betterAuth({
    appName: "BAK Terminkalender",
    baseURL,
    secret,
    trustedOrigins: origins,
    database: prismaAdapter(getDb(), { provider: "postgresql", transaction: true }),
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      minPasswordLength: minimumPasswordLength(),
      maxPasswordLength: 128,
    },
    databaseHooks: {
      session: {
        create: {
          before: async (session) => {
            const user = await getDb().user.findUnique({
              where: { id: session.userId },
              select: { is_active: true },
            });
            return user?.is_active === true;
          },
        },
      },
    },
    session: {
      expiresIn: 60 * 60 * 12,
      disableSessionRefresh: true,
      cookieCache: { enabled: false },
    },
    rateLimit: {
      enabled: true,
      storage: "database",
      customRules: { "/sign-in/email": { window: 60, max: 8 } },
    },
    advanced: {
      useSecureCookies: baseURL.startsWith("https:"),
      ipAddress: {
        ipAddressHeaders: process.env.VERCEL === "1" ? ["x-vercel-forwarded-for"] : [],
      },
    },
  });
}

let auth: ReturnType<typeof createAuth> | undefined;

export function getAuth() {
  return auth ??= createAuth();
}

export function getSession(headers: Headers) {
  return getAuth().api.getSession({ headers });
}

export function requireTrustedOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin || !allowedOrigins().includes(origin)) {
    throw new HttpError(403, "Anfrage von einer anderen Herkunft abgelehnt.");
  }
}
