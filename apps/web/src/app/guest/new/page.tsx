import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { BOARD_TEMPLATE_IDS, type BoardTemplateId } from "@forma/shared";
import { GuestStart } from "@/features/auth/components/guest-start";
import { getServerSessionUser } from "@/lib/server/auth";

export const metadata: Metadata = { title: "Start a board as a guest" };
export const dynamic = "force-dynamic";

function parseTemplate(value: string | string[] | undefined): BoardTemplateId {
  const candidate = typeof value === "string" ? value : undefined;
  return candidate && (BOARD_TEMPLATE_IDS as readonly string[]).includes(candidate)
    ? (candidate as BoardTemplateId)
    : "blank";
}

export default async function GuestNewPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await getServerSessionUser();
  if (user) redirect("/dashboard");
  const params = await searchParams;
  return <GuestStart initialTemplate={parseTemplate(params.template)} />;
}
