import type { Metadata } from "next";
import { VerifyEmailStatus } from "@/features/auth/components/password-reset-forms";

export const metadata: Metadata = { title: "Verify email" };

export default async function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;
  return <VerifyEmailStatus token={token ?? ""} />;
}
