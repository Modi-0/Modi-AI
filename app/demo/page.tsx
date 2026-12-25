import type { Metadata } from "next";
import ModiDemo from "@/components/modi-demo";

export const metadata: Metadata = {
  title: "Modi Demo | Modupath",
  description: "Preview the Modi study workspace without signing in.",
  robots: { index: false, follow: false },
};

export default function DemoPage() {
  return <ModiDemo />;
}
