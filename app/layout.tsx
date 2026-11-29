import type { Metadata, Viewport } from "next";
import { DM_Mono, Newsreader, Playfair_Display, Rubik } from "next/font/google";
import "./globals.css";

const ui = Rubik({ subsets: ["latin"], variable: "--font-ui" });
const prose = Newsreader({ subsets: ["latin"], style: ["normal", "italic"], axes: ["opsz"], variable: "--font-prose" });
const display = Playfair_Display({ subsets: ["latin"], weight: ["700", "800"], variable: "--font-display" });
const mono = DM_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-mono" });

export const metadata: Metadata = {
  title: { default: "Stet", template: "%s · Stet" },
  description: "A private writing studio.",
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#1d2a22" };

/** Sets a saved light or dark choice before anything is drawn, so the page never flashes. */
const THEME = `try{var t=localStorage.getItem("stet-theme");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${ui.variable} ${prose.variable} ${display.variable} ${mono.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
