import type { Metadata, Viewport } from "next";
import { Nunito_Sans, Prosto_One } from "next/font/google";
import "./globals.css";

const display = Prosto_One({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-display",
});

const sans = Nunito_Sans({
  subsets: ["latin"],
  variable: "--font-sans",
});

export const metadata: Metadata = {
  title: "Meal tracker",
  description: "Daily checklist and monthly calendar for the 1500 kcal plan.",
  appleWebApp: {
    capable: true,
    title: "Meal tracker",
    statusBarStyle: "default",
  },
  icons: {
    icon: "/icon.svg",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#111111",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${display.variable} ${sans.variable}`}>
      <body>{children}</body>
    </html>
  );
}
