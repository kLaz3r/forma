"use client";

import { Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SimpleTooltip } from "@/components/ui/tooltip";
import { useTheme } from "@/components/theme-provider";
import { cn } from "@/lib/utils";

export function ThemeToggle({ className }: { className?: string }) {
  const { toggleTheme } = useTheme();
  return (
    <SimpleTooltip label="Toggle light / dark mode">
      <Button
        variant="outline"
        size="icon-sm"
        aria-label="Toggle dark mode"
        data-testid="theme-toggle"
        onClick={toggleTheme}
        className={cn("text-muted-foreground", className)}
      >
        <Sun className="hidden dark:block" />
        <Moon className="block dark:hidden" />
      </Button>
    </SimpleTooltip>
  );
}
