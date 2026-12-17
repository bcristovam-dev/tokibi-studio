"use client";

import { Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";

const STORAGE_KEY = "tokibi-theme";

export function ThemeToggle() {
  function toggleTheme() {
    const nextDark = !document.documentElement.classList.contains("dark");
    document.documentElement.classList.toggle("dark", nextDark);
    try {
      localStorage.setItem(STORAGE_KEY, nextDark ? "dark" : "light");
    } catch {
      // Ignore storage errors in private mode
    }
  }

  return (
    <Button
      type="button"
      size="icon"
      variant="outline"
      className="h-8 w-8"
      title="Alternar tema claro / escuro"
      aria-label="Alternar tema claro / escuro"
      onClick={toggleTheme}
    >
      <Moon className="h-3.5 w-3.5 dark:hidden" />
      <Sun className="hidden h-3.5 w-3.5 dark:block" />
    </Button>
  );
}
