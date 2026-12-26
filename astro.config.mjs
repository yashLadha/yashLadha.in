import { existsSync, readFileSync } from "node:fs";
import { defineConfig } from "astro/config";
import tailwindcss from "@tailwindcss/vite";
import react from "@astrojs/react";

import sitemap from "@astrojs/sitemap";

/** Date of the last real revision of a post, or undefined for other pages. */
function postLastmod(url) {
  const slug = new URL(url).pathname.match(/^\/blog\/([^/]+)$/)?.[1];
  const file = slug && new URL(`./src/pages/blog/${slug}.md`, import.meta.url);
  if (!file || !existsSync(file)) return undefined;
  const frontmatter = readFileSync(file, "utf8").split("---")[1];
  const date = ["updatedDate", "pubDate"]
    .map((key) => frontmatter.match(new RegExp(`^${key}: "(.+)"$`, "m"))?.[1])
    .find(Boolean);
  if (!date) throw new Error(`No quoted pubDate or updatedDate in ${file.pathname}`);
  return new Date(`${date} UTC`).toISOString();
}

export default defineConfig({
  site: "https://yashladha.in",
  prefetch: true,
  // Astro 7 defaults to "jsx", which strips spaces between inline elements such as links in prose.
  compressHTML: true,
  trailingSlash: "never",
  markdown: {
    shikiConfig: {
      themes: {
        light: "github-light",
        dark: "tokyo-night",
      },
    },
  },
  build: {
    format: "file", // Fix trailing slash never in production builds
  },
  vite: {
    plugins: [tailwindcss()],
  },
  integrations: [
    react(),
    sitemap({
      serialize: (item) => ({ ...item, lastmod: postLastmod(item.url) }),
    }),
  ],
});
