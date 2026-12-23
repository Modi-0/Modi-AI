import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Modi — Your Pathway to Excellence",
  description: "A Scottish-first AI study companion for National 4, National 5, Higher, Advanced Higher, college and university learners.",
  applicationName: "Modi by Modupath",
  appleWebApp: { capable: true, title: "Modi", statusBarStyle: "black-translucent" },
  manifest: "/manifest.webmanifest"
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#090d17" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en-GB">
      <body>{children}</body>
    </html>
  );
}
