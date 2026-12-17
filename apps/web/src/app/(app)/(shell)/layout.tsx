import { redirect } from "next/navigation";
import { CommandPalette } from "@/features/command-palette/command-palette";
import { AppHeader } from "@/features/shell/components/app-header";
import { getServerSessionUser } from "@/lib/server/auth";

export default async function ShellLayout({ children }: { children: React.ReactNode }) {
  const user = await getServerSessionUser();
  if (!user) redirect("/sign-in");
  return (
    <div className="flex min-h-dvh flex-col">
      <AppHeader user={user} />
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6 lg:px-8">{children}</main>
      <CommandPalette />
    </div>
  );
}
