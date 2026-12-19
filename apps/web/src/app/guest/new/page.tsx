import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { GuestStart } from "@/features/auth/components/guest-start";
import { getServerSessionUser } from "@/lib/server/auth";

export const metadata: Metadata = { title: "Start a board as a guest" };
export const dynamic = "force-dynamic";

export default async function GuestNewPage() {
  const user = await getServerSessionUser();
  if (user) redirect("/dashboard");
  return <GuestStart />;
}
