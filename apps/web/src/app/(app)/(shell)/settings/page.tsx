import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SettingsView } from "@/features/settings/components/settings-view";
import { getServerSessionUser } from "@/lib/server/auth";

export const metadata: Metadata = { title: "Settings" };
export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const user = await getServerSessionUser();
  if (!user) redirect("/sign-in");
  return <SettingsView user={user} />;
}
