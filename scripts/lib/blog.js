/**
 * Network access to the PlayStation.Blog: post discovery via the WordPress
 * sitemap and article download. No dependencies (built-in fetch, Node >= 20).
 */

import { postType } from './parse.js';

const BLOG_ORIGIN = 'https://blog.playstation.com';
const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';

export async function fetchText(url) {
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT, Accept: '*/*' } });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.text();
}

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
  return [...posts].sort().reverse();
}
