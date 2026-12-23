import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"
import { resolve } from "path"

export default defineConfig({
  plugins: [react()],
  base: "./",
  build: {
    outDir: "build",
    manifest: true,
    rollupOptions: {
      input: {
        index: resolve(__dirname, "index.html"),
        audience: resolve(__dirname, "audience.html"),
        pptx: resolve(__dirname, "pptx.html"),
      },
    },
  },
  server: {
    open: true,
  },
  resolve: {
    alias: {
      bulma: resolve(__dirname, "node_modules/bulma/bulma.sass"),
    },
  },
})
