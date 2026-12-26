import type { MarkdownInstance } from "astro";
import type { Post } from "../types/Post";
import { normalizePath } from "./utils";

export type PostSummary = {
  title: string;
  description: string;
  url: string;
  /** Display date, e.g. "Jan 12, 2025". */
  date: string;
  /** ISO date for `<time datetime>` and sorting, e.g. "2025-01-12". */
  isoDate: string;
  /** Set when the post was revised after publication. */
  updated?: { date: string; isoDate: string };
  minutes: number;
  heroImage?: string;
};

const WORDS_PER_MINUTE = 225;

/** Social preview image: a raster hero as is, otherwise the card rendered by pages/og/[slug].png.ts. */
export const ogImage = (post: PostSummary) =>
  post.heroImage && !post.heroImage.endsWith(".svg") ? post.heroImage : `/og/${post.url.split("/").pop()}.png`;

const displayDate = (date: Date) =>
  date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });

const isoDay = (date: Date) => date.toISOString().slice(0, 10);

// Frontmatter dates like "Jan 12 2025" carry no timezone. Parse and format them in UTC so the
// build machine's timezone cannot shift them by a day.
const parseDate = (date: string) => new Date(`${date} UTC`);

function parsePubDate(post: MarkdownInstance<Post>): Date {
  const { pubDate } = post.frontmatter;
  if (!pubDate) throw new Error(`Missing pubDate in ${post.file}`);
  return parseDate(pubDate);
}

function postUrl(post: MarkdownInstance<Post>): string {
  if (!post.url)
    throw new Error(`Post outside src/pages has no URL: ${post.file}`);
  return normalizePath(post.url);
}

/** All blog posts, newest first. */
export async function loadPosts(): Promise<PostSummary[]> {
  const modules = Object.values(
    import.meta.glob<MarkdownInstance<Post>>("../pages/blog/*.{md,mdx}", {
      eager: true,
    }),
  );

  const posts = modules.map((post) => {
    const published = parsePubDate(post);
    const { updatedDate } = post.frontmatter;
    const updated = updatedDate ? parseDate(updatedDate) : undefined;
    const words = post.rawContent().split(/\s+/).filter(Boolean).length;
    return {
      title: post.frontmatter.title,
      description: post.frontmatter.description,
      url: postUrl(post),
      date: displayDate(published),
      isoDate: isoDay(published),
      updated: updated && { date: displayDate(updated), isoDate: isoDay(updated) },
      minutes: Math.max(1, Math.ceil(words / WORDS_PER_MINUTE)),
      heroImage: post.frontmatter.heroImage,
    };
  });

  return posts.sort((a, b) => b.isoDate.localeCompare(a.isoDate));
}
