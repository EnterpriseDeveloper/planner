export function minimumPasswordLength(environment = process.env.VERCEL_ENV) {
  return environment === "preview" || environment === "production" ? 8 : 14;
}
