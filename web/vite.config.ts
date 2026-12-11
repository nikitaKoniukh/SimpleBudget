import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["icon.svg"],
      manifest: {
        name: "SyncMonth — семейный бюджет",
        short_name: "SyncMonth",
        description: "Family monthly budget",
        lang: "ru",
        theme_color: "#3d7a5f",
        background_color: "#f7f4ef",
        display: "standalone",
        start_url: "/",
        icons: [
          { src: "icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
          { src: "icon.svg", sizes: "any", type: "image/svg+xml", purpose: "maskable" },
        ],
      },
      // /__/ is Firebase Hosting's auth handler: the service worker must not answer it.
      workbox: { navigateFallback: "/index.html", navigateFallbackDenylist: [/^\/__\//] },
    }),
  ],
  build: {
    rolldownOptions: {
      output: {
        advancedChunks: {
          groups: [
            { name: "firebase", test: /node_modules[\\/](@firebase|firebase)/ },
            { name: "react", test: /node_modules[\\/](react|react-dom|react-router|scheduler)/ },
          ],
        },
      },
    },
  },
  test: { environment: "node" },
});
