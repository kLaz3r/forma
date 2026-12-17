import { redirect } from "next/navigation";
import { getServerSessionUser } from "@/lib/server/auth";

/**
 * Authenticated area guard. Every protected page is validated server-side
 * against the Better Auth session cookie before anything renders.
 */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getServerSessionUser();
  if (!user) redirect("/sign-in");
  return <>{children}</>;
}
