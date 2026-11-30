"use client";

import { ThemeProvider } from "./theme-provider";
import { Toaster } from "./ui/sonner";
import { NavigationProgress } from "./navigation-progress";
import { PostHogIdentify } from "./posthog-identify";

export default function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="light" enableSystem={false} disableTransitionOnChange>
      <NavigationProgress />
      <PostHogIdentify />
      {children}
      <Toaster />
    </ThemeProvider>
  );
}
