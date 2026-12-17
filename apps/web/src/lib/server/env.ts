function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

export function getDatabaseUrl(): string {
  return required("DATABASE_URL");
}

export function getAuthSecret(): string {
  return required("BETTER_AUTH_SECRET");
}

export function getAuthBaseUrl(): string {
  return process.env.BETTER_AUTH_URL ?? process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
}

export function getCollabJwtSecret(): string {
  const secret = required("COLLAB_JWT_SECRET");
  if (secret.length < 16) {
    throw new Error("COLLAB_JWT_SECRET must be at least 16 characters long.");
  }
  return secret;
}
