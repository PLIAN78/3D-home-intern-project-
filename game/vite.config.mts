import fs from "node:fs";
import path from "node:path";
import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

/**
 * "Caivan: Build It!" — a separate app (own dev server and build) that reuses
 * Home Studio's code: `@/…` resolves to the repo root, exactly as in the
 * Next.js app, so communities, house geometry and materials are shared.
 */
const repoRoot = path.resolve(import.meta.dirname, "..");
const outDir = path.resolve(repoRoot, "dist-game");

/**
 * Empties dist-game before each build but keeps its `.vercel` link, so
 * `vercel --prod` run from dist-game keeps deploying the built files to the
 * game's own project. (Linking from inside the repo with the newer Vercel CLI
 * links the whole repository instead, which builds Home Studio, not the game.)
 */
function keepVercelLink(): Plugin {
  return {
    name: "keep-vercel-link",
    apply: "build",
    buildStart() {
      if (!fs.existsSync(outDir)) return;
      for (const entry of fs.readdirSync(outDir)) if (entry !== ".vercel") fs.rmSync(path.join(outDir, entry), { recursive: true, force: true });
    },
  };
}

export default defineConfig(({ mode }) => {
  // Shared code reads `process.env.NEXT_PUBLIC_*` (Next.js inlines those); give Vite the same values.
  const env: Record<string, string> = { NODE_ENV: mode === "production" ? "production" : "development" };
  // Same sources as Next.js: the repo's .env files, then the shell (loadEnv merges both).
  Object.assign(env, loadEnv(mode, repoRoot, "NEXT_PUBLIC_"));
  return {
    root: import.meta.dirname,
    // Relative asset paths, so the built game works from any folder or sub-path.
    base: "./",
    plugins: [react(), keepVercelLink()],
    define: { "process.env": JSON.stringify(env) },
    resolve: { alias: [{ find: /^@\//, replacement: repoRoot + "/" }] },
    server: { port: 5180, fs: { allow: [repoRoot] } },
    preview: { port: 5181 },
    build: { outDir, emptyOutDir: false, chunkSizeWarningLimit: 4000 },
  };
});
