import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Modi — Your Pathway to Excellence",
    short_name: "Modi",
    description: "A Scottish-first study companion by Modupath.",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#090d17",
    theme_color: "#090d17",
    categories: ["education", "productivity"],
    icons: [{ src: "/modi-icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any maskable" }]
  };
}