import type { MetadataRoute } from "next";

/** Lets Android (Chrome) and iOS (Safari → Share → Add to Home Screen) install the tester like an app. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Golpo Voice",
    short_name: "Golpo Voice",
    description: "Turn a Bangla story into one audio file, with a different voice for each character.",
    start_url: "/voice",
    display: "standalone",
    orientation: "portrait",
    background_color: "#fafaf9",
    theme_color: "#171717",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
