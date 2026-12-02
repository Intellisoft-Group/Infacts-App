import {
  detectFeedKind,
  parseFeedBody,
  parseJsonFeed,
} from "../src/lib/ingest/rss";

const rss =
  '<?xml version="1.0"?><rss><channel><item><title>Hello</title><link>https://example.com/a</link><pubDate>Mon, 01 Dec 2025 10:00:00 GMT</pubDate></item></channel></rss>';
const atom =
  '<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><entry><title>A</title><link href="https://example.com/b"/><updated>2025-12-01T10:00:00Z</updated></entry></feed>';
const jf = JSON.stringify({
  version: "https://jsonfeed.org/version/1.1",
  items: [
    {
      id: "1",
      url: "https://example.com/c",
      title: "JSON item",
      date_published: "2025-12-01T10:00:00Z",
    },
  ],
});
const idx =
  '<?xml version="1.0"?><sitemapindex><sitemap><loc>https://example.com/s1.xml</loc></sitemap></sitemapindex>';
const news =
  '<?xml version="1.0"?><urlset xmlns:news="http://www.google.com/schemas/sitemap-news/0.9"><url><loc>https://example.com/n</loc><news:news><news:title>న్యూస్</news:title><news:publication_date>2025-12-01T10:00:00+05:30</news:publication_date></news:news></url></urlset>';

console.log("rss", detectFeedKind(rss), parseFeedBody(rss).length);
console.log("atom", detectFeedKind(atom), parseFeedBody(atom).length);
console.log("json", detectFeedKind(jf), parseJsonFeed(jf).length);
console.log("index", detectFeedKind(idx));
console.log("news", detectFeedKind(news), parseFeedBody(news).length);
