import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

// Kinector is an installable web app (PWA): leaders open the link once,
// tap "Add to Home Screen", and it behaves like a phone app.
export default defineConfig(({ mode }) => ({
  base: "./",
  plugins: [
    react(),
    VitePWA({
      disable: mode === "ios", // the iPhone app carries its files with it
      registerType: "autoUpdate",
      includeAssets: ["icon.svg", "apple-touch-icon.png"],
      manifest: {
        name: "Kinector",
        short_name: "Kinector",
        description: "Kinecting your team to its mission and vision.",
        start_url: "./",
        scope: "./",
        display: "standalone",
        background_color: "#f4f1ec",
        theme_color: "#2347c8",
        icons: [
          { src: "icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "icon-512-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,png,woff2}"],
        navigateFallbackDenylist: [/^\/functions\//, /^\/(welcome|privacy|terms|support)/],
        // The name-tag finder is large; it downloads the first time someone adds a photo.
        globIgnores: ["ocr/**"],
        // Shows phone notifications and opens the right screen when one is tapped.
        importScripts: ["push-sw.js"],
      },
    }),
  ],
}));
