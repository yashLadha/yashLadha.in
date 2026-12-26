import rss from "@astrojs/rss";
import type { APIRoute } from "astro";
import { loadPosts } from "../lib/posts";

export const GET: APIRoute = async ({ site }) =>
  rss({
    title: "Yash Ladha",
    description:
      "Measured comparisons of Kafka clients and AWS Lambda runtimes, plus developer tooling guides.",
    site: site!,
    trailingSlash: false,
    items: (await loadPosts()).map((post) => ({
      title: post.title,
      description: post.description,
      link: post.url,
      pubDate: new Date(post.isoDate),
    })),
  });
