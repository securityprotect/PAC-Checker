import type { Metadata } from "next";
import { Bitter, IBM_Plex_Mono } from "next/font/google";
import "./globals.css";

const bitter = Bitter({
  variable: "--font-display",
  subsets: ["latin"],
});

const plexMono = IBM_Plex_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

export const metadata: Metadata = {
  title: "PAC Flow",
  description: "Premium PAC testing, tracing, and routing analysis.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${bitter.variable} ${plexMono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
