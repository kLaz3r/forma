import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SignInForm } from "@/features/auth/components/auth-forms";
import { getEnabledSocialProviders, getServerSessionUser } from "@/lib/server/auth";
import { safeNextPath } from "@/lib/utils";

export const metadata: Metadata = { title: "Sign in" };

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const user = await getServerSessionUser();
  const { next } = await searchParams;
  const target = safeNextPath(next);
  if (user) redirect(target);
  return <SignInForm next={target} providers={getEnabledSocialProviders()} />;
}
