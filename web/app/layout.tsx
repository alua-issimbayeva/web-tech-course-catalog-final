import type { Metadata } from "next";
import "./globals.css";
import { Geist } from "next/font/google";
import { SiteNav } from "@/components/SiteNav";
import { cn } from "@/lib/utils";

const geist = Geist({ subsets: ["latin"], variable: "--font-sans" });

export const metadata: Metadata = {
  title: { default: "Course Catalog", template: "%s · Course Catalog" },
  description: "Video courses: browse the catalog, enroll and track your progress.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={cn("font-sans", geist.variable)} suppressHydrationWarning>
      <body className="app-frame min-h-screen p-2 text-foreground sm:p-3 lg:p-4">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-xl focus:bg-white focus:px-4 focus:py-2 focus:text-primary focus:shadow-lg"
        >
          Skip to content
        </a>
        {/* the light, grid-lined sheet inside the blue frame */}
        <div className="bg-grid mx-auto flex min-h-[calc(100dvh-1rem)] max-w-[1600px] flex-col rounded-[1.75rem] shadow-[0_30px_80px_-30px_oklch(0.2_0.1_268/0.6)] sm:min-h-[calc(100dvh-1.5rem)] lg:min-h-[calc(100dvh-2rem)] lg:rounded-[2.25rem]">
          <SiteNav />
          <main id="main" className="mx-auto w-full max-w-7xl flex-1 px-4 pt-8 pb-16 sm:px-6 sm:pt-12">
            {children}
          </main>
          <footer className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-2 border-t border-border/70 px-4 py-6 text-xs text-muted-foreground sm:px-6">
            <span>Course Catalog</span>
            <span>Advanced Web Technologies · final project</span>
          </footer>
        </div>
      </body>
    </html>
  );
}
