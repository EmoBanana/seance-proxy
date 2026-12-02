/** @type {import('next').NextConfig} */
const nextConfig = {
  // The key-leak test builds into its own folder so it never disturbs a dev or production build.
  distDir: process.env.SEANCE_DIST_DIR || ".next",
  // Native or local-only modules are loaded at run time, never bundled.
  serverExternalPackages: ["better-sqlite3", "ollama", "@google/genai"],
  // The sample vaults and seed data are read as real files, so a serverless build must ship them.
  // Keys are matched against route paths. The API is one catch-all function; the other entries cover any future route file.
  outputFileTracingIncludes: {
    "/api/[[...path]]": ["./vaults/**/*", "./data/**/*"],
    "/api/**/*": ["./vaults/**/*", "./data/**/*"],
  },
};
export default nextConfig;
