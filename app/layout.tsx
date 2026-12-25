import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Modi — Student Study Space",
  description: "Sign in to Modi, a study companion for Scottish learners.",
  applicationName: "Modi by Modupath",
  icons: { icon: "/modi-icon.svg" },
  appleWebApp: { capable: true, title: "Modi", statusBarStyle: "default" },
  manifest: "/manifest.webmanifest"
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#f5f8f2"
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en-GB">
      <body>{children}</body>
    </html>
  );
}
