import type { Metadata, Viewport } from "next";
import { Instrument_Sans, Instrument_Serif } from "next/font/google";
import AgentationToolbar from "@/components/AgentationToolbar";
import { TooltipProvider } from "@/components/ui/tooltip";
import "./globals.css";

const sans = Instrument_Sans({
  variable: "--font-sans",
  subsets: ["latin"],
});

const serif = Instrument_Serif({
  variable: "--font-serif",
  weight: "400",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Carried or Got Carried — Valorant",
  description:
    "Paste your Riot ID and find out which Valorant matches you carried, got carried, dragged down, or costed — plus the RR pace you could recover by cleaning up similar losses.",
};

export const viewport: Viewport = {
  colorScheme: "dark",
  themeColor: "#0c0f14",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${sans.variable} ${serif.variable} h-full`} suppressHydrationWarning>
      <body
        className="min-h-full flex flex-col"
        suppressHydrationWarning
        style={{
          background: "radial-gradient(ellipse 80% 55% at 18% 4%, rgba(52, 211, 153, 0.11), transparent 62%), radial-gradient(ellipse 70% 48% at 88% 12%, rgba(56, 189, 248, 0.11), transparent 64%), radial-gradient(ellipse 65% 50% at 72% 82%, rgba(251, 113, 133, 0.06), transparent 68%), linear-gradient(150deg, #111720 0%, #0c1016 48%, #090b10 100%)",
          backgroundAttachment: "fixed",
        }}
      >
        <a href="#main-content" className="fixed left-3 top-3 z-[100001] -translate-y-20 bg-primary px-4 py-3 font-semibold text-primary-foreground transition-transform duration-150 focus:translate-y-0">
          Skip to content
        </a>
        <TooltipProvider delay={350}>{children}</TooltipProvider>
        <AgentationToolbar />
      </body>
    </html>
  );
}
