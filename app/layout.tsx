import type { Metadata } from "next";
import Script from "next/script";
import { Geist } from "next/font/google";
import AgentationToolbar from "@/components/AgentationToolbar";
import AuthStateProvider from "@/components/AuthStateProvider";
import { TooltipProvider } from "@/components/ui/tooltip";
import { currentUser } from "@/lib/replay/auth";
import "./globals.css";

const geist = Geist({
  variable: "--font-sans",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "Carried · VALORANT improvement reports",
    template: "%s · Carried",
  },
  description:
    "Review trusted VALORANT match evidence, understand your performance, and contribute replay files for deeper future analysis.",
};

export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const user = await currentUser();
  const initialUser = user ? { id: user.id, handle: user.handle, role: user.role } : null;
  return (
    <html lang="en" className={`${geist.variable} h-full`} suppressHydrationWarning>
      <body
        className="min-h-full flex flex-col"
        suppressHydrationWarning
        style={{
          background: "radial-gradient(ellipse 80% 55% at 18% 4%, rgba(52, 211, 153, 0.11), transparent 62%), radial-gradient(ellipse 70% 48% at 88% 12%, rgba(56, 189, 248, 0.11), transparent 64%), radial-gradient(ellipse 65% 50% at 72% 82%, rgba(251, 113, 133, 0.06), transparent 68%), linear-gradient(150deg, #111720 0%, #0c1016 48%, #090b10 100%)",
          backgroundAttachment: "fixed",
        }}
      >
        <template
          data-impeccable-direction
          dangerouslySetInnerHTML={{
            __html: "<!-- DIRECTION: FORM=approved stats-first match report (third revised composition); SEED=16c9bed0; CANON=beta profile and PUUID career flow plus Leetify/SCOPE-like report; STRUCTURE=beta profile history -> match report -> secondary exact upload, with public bulk contribution; AVOID=replay-first product framing, invented metrics, nested card grids, internal agent codenames. FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, and DESIGN.md -->",
          }}
        />
        <a href="#main-content" className="fixed left-3 top-3 z-[100001] -translate-y-20 bg-primary px-4 py-3 font-semibold text-primary-foreground transition-transform duration-150 focus:translate-y-0">
          Skip to content
        </a>
        <AuthStateProvider initialUser={initialUser}>
          <TooltipProvider delay={350}>{children}</TooltipProvider>
          <AgentationToolbar />
        </AuthStateProvider>
        {process.env.NODE_ENV === "development" && (
          <Script src="https://mcp.figma.com/mcp/html-to-design/capture.js" strategy="afterInteractive" />
        )}
      </body>
    </html>
  );
}
