import type { MetadataRoute } from "next";

/** Lets a browser install Stet as an app with its own window. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Stet",
    short_name: "Stet",
    description: "A private writing studio.",
    start_url: "/",
    display: "standalone",
    background_color: "#fafaf6",
    theme_color: "#1d2a22",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
    ],
  };
}
