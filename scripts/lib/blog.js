/**
 * Finds the lineup posts of the PlayStation.Blog via its WordPress sitemap.
 */

import { fetchText } from './http.js';
import { postType } from './parse.js';

const BLOG_ORIGIN = 'https://blog.playstation.com';

function locs(xml) {
  return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim());
}

/**
 * URLs of all Monthly Games / Game Catalog posts published in the given years
 * (plus the "recent" sitemap), newest first.
 */
export async function discoverPosts(years) {
  const index = locs(await fetchText(`${BLOG_ORIGIN}/sitemap.xml`));
  const sitemaps = index.filter((u) => /posts-recent/.test(u) || years.some((y) => u.includes(`posts-${y}`)));
  const posts = new Set();
  for (const sitemap of sitemaps) {
    for (const url of locs(await fetchText(sitemap))) {
      const m = /blog\.playstation\.com\/(20\d{2})\/\d{2}\/\d{2}\/([^/]+)/.exec(url);
      if (!m || !years.includes(Number(m[1]))) continue;
      if (postType(m[2].replace(/-/g, ' '))) posts.add(url);
    }
  }
  if (!posts.size) throw new Error('No lineup posts found in the PlayStation.Blog sitemap');
  return [...posts].sort().reverse();
}
