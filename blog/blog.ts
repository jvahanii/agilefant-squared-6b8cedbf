/**
 * Dr. Agilefant's Blog, at /blog.
 *
 * Plain pages, made when the site is built: they are not part of the app, run
 * no script, and are there for search engines and feed readers as they are.
 *
 * A post is one file in blog/posts, named by its date and its address:
 * 2026-04-14-agilefant-rides-again.html is /blog/2026/04/14/agilefant-rides-again/.
 * It starts with its title (and language and tags) between two lines of ---,
 * and the rest is the text as HTML. Its pictures are in public/blog/images.
 * The blog was on WordPress, at dragilefant.com, until December 2026, and the
 * addresses are the ones it had there with /blog in front, so that one rule
 * can send the old links here. Comments made there are in comments.json.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const SITE = "https://agilefant.org";
const TITLE = "Dr. Agilefant's Blog";
const TAGLINE = "Musings from the ivory tower and the trench";

export interface BlogPost {
  slug: string;
  /** yyyy-mm-dd */
  date: string;
  title: string;
  lang: string;
  tags: string[];
  html: string;
  /** Its address on the site: /blog/2026/04/14/agilefant-rides-again/ */
  path: string;
}

export interface BlogComment {
  id: number;
  /** The comment this one answers. */
  replyTo?: number;
  name: string;
  date: string;
  html: string;
}

const escape = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The words of some HTML, as they read. */
const plain = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .replace(/ ([.,!?;:)])/g, "$1")
    .trim();

export function parsePost(fileName: string, source: string): BlogPost {
  const name = /^(\d{4})-(\d\d)-(\d\d)-([a-z0-9-]+)\.html$/.exec(fileName);
  if (!name) throw new Error(`blog/posts/${fileName}: name it like 2026-04-14-agilefant-rides-again.html`);
  const parts = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(source);
  if (!parts) throw new Error(`blog/posts/${fileName}: start it with its title between two lines of ---`);
  const facts = new Map(
    parts[1].split(/\r?\n/).map((line) => {
      const at = line.indexOf(":");
      return [line.slice(0, at).trim(), line.slice(at + 1).trim()] as const;
    }),
  );
  const title = facts.get("title");
  if (!title) throw new Error(`blog/posts/${fileName}: it has no title`);
  const [, year, month, day, slug] = name;
  return {
    slug,
    date: `${year}-${month}-${day}`,
    title,
    lang: facts.get("lang") || "en",
    tags: (facts.get("tags") ?? "").split(",").map((t) => t.trim()).filter(Boolean),
    html: parts[2].trim(),
    path: `/blog/${year}/${month}/${day}/${slug}/`,
  };
}

/** Every post, newest first. */
export function loadPosts(root: string): BlogPost[] {
  const dir = join(root, "blog", "posts");
  return readdirSync(dir)
    .filter((f) => f.endsWith(".html"))
    .map((f) => parsePost(f, readFileSync(join(dir, f), "utf8")))
    .sort((a, b) => b.date.localeCompare(a.date));
}

/** What a post opens with, for the front page, search engines and link previews. */
function opening(post: BlogPost, length: number): string {
  const paragraphs = [...post.html.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/g)].map((m) => plain(m[1])).filter((t) => t.length > 40);
  const text = paragraphs[0] ?? plain(post.html);
  return text.length <= length ? text : `${text.slice(0, text.lastIndexOf(" ", length))}…`;
}

const firstImage = (post: BlogPost) => /<img[^>]*\ssrc="([^"]+)"/.exec(post.html)?.[1];

const longDate = (date: string, lang: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString(lang === "fi" ? "fi-FI" : "en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });

const minutes = (post: BlogPost) => Math.max(1, Math.ceil(plain(post.html).split(" ").length / 250));

const meta = (post: BlogPost) =>
  `<p class="meta"><time datetime="${post.date}">${longDate(post.date, "en")}</time> · ${minutes(post)} min read</p>`;

const STYLE = `
:root{color-scheme:light}
*{box-sizing:border-box}
body{margin:0;background:#fff;color:#383838;font:18px/1.75 Georgia,"Times New Roman",serif;overflow-wrap:break-word}
header,h1,h2,h3,h4,.meta,.more,nav,footer,.comment-by,.tags{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Oxygen-Sans,Ubuntu,Cantarell,"Helvetica Neue",sans-serif}
a{color:#0077a8;text-decoration:none}
a:hover,a:focus-visible{text-decoration:underline}
header{padding:46px 20px 0;text-align:center}
header img{display:block;margin:0 auto 18px;border-radius:50%}
.site-title{margin:0;font-size:38px;line-height:1.2;font-weight:700}
.site-title a{color:#333332}
.tagline{margin:4px 0 0;font-size:17px;line-height:1.4;color:#6b6b6b}
header nav{margin-top:28px;font-size:16px;font-weight:700}
header nav a+a{margin-left:24px}
main{max-width:780px;margin:0 auto;padding:72px 20px 24px}
h1,h2,h3,h4{color:#333332;line-height:1.2;margin:1.6em 0 .6em}
main h1.title,h2.title{margin:0;font-size:47px;line-height:1.3}
h2.title{font-size:34px}
h2.title a{color:inherit}
.meta{margin:8px 0 40px;font-size:14px;color:#6b6b6b}
.content{font-size:19px}
.content h1{font-size:36px}.content h2{font-size:32px}.content h3{font-size:24px}.content h4{font-size:20px}
.content p,.content ul,.content ol,.content table{margin:0 0 1.3em}
.content img{display:block;max-width:100%;height:auto;margin:0 auto 1.3em;border-radius:2px}
.content figure{margin:0 0 1.6em}
.content figure img{margin-bottom:.5em}
.content figcaption{text-align:center;font-size:15px;line-height:1.5;color:#6b6b6b}
.content blockquote{margin:0 0 1.3em;padding-left:22px;border-left:4px solid #ddd;font-style:italic}
.content table{width:100%;border-collapse:collapse;font-size:16px;line-height:1.5}
.content td,.content th{padding:8px;border:1px solid #ddd;text-align:left;vertical-align:top}
@media(min-width:1140px){.content img.wide{width:1100px;max-width:none;margin-left:-180px}}
.contents{margin:0 0 64px;padding:24px 28px 20px;background:#f7f7f7;border-radius:4px;font-size:17px;line-height:1.4}
.contents h2{margin:0 0 14px;font-size:20px}
.contents ol{list-style:none;margin:0;padding:0}
.contents li{display:flex;gap:16px;padding:6px 0}
.contents time{flex:0 0 74px;font-weight:400;font-size:15px;line-height:24px;color:#6b6b6b}
.excerpt{margin:0 0 56px;padding-bottom:56px;border-bottom:1px solid #e6e6e6}
.excerpt:last-child{border:0}
.excerpt .meta{margin-bottom:16px}
.excerpt img{display:block;max-width:100%;max-height:360px;width:auto;height:auto;margin:0 0 18px;border-radius:2px}
.excerpt p{margin:0 0 8px}
.more{font-size:16px;font-weight:700}
.tags{margin:40px 0 0;font-size:14px;color:#6b6b6b}
.comments{margin-top:56px;padding-top:8px;border-top:1px solid #e6e6e6;font-size:17px}
.comments ol{list-style:none;margin:0;padding:0}
.comments ol ol{margin-left:28px}
.comments li{margin:0 0 28px}
.comments p{margin:0 0 .8em}
.comment-by{font-size:15px;color:#6b6b6b}
.comment-by b{color:#333332}
.neighbours{display:flex;flex-wrap:wrap;justify-content:space-between;gap:16px 40px;margin-top:56px;padding-top:28px;border-top:1px solid #e6e6e6;line-height:1.4}
.neighbours a{flex:1 1 220px;margin:0}
.neighbours a+a{text-align:right}
.neighbours small{display:block;font-weight:400;color:#6b6b6b}
footer{padding:40px 20px 56px;text-align:center;font-size:14px;color:#6b6b6b}
@media(max-width:600px){header{padding-top:28px}main{padding-top:44px}.site-title{font-size:30px}main h1.title{font-size:32px}h2.title{font-size:26px}.contents{margin-bottom:48px;padding:20px 18px 14px}.contents li{gap:10px}.content{font-size:18px}.content h1{font-size:28px}.content h2{font-size:26px}.content h3{font-size:22px}.content [style*="padding-left"]{padding-left:12px!important}.comments ol ol{margin-left:14px}.content table,.content tbody,.content tr,.content td,.content th{display:block;border:0}.content tr{padding:10px 0;border-bottom:1px solid #ddd}.content td,.content th{padding:2px 0}}
`.trim();

function page(options: {
  title: string;
  description: string;
  path: string;
  lang: string;
  image?: string;
  published?: string;
  onFrontPage?: boolean;
  body: string;
}): string {
  const url = SITE + options.path;
  const image = SITE + (options.image ?? "/blog/images/icon.webp");
  // The front page's heading is the blog's name; a post's is its own title.
  const name = options.onFrontPage ? "h1" : "p";
  return `<!doctype html>
<html lang="${options.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(options.title)}</title>
<meta name="description" content="${escape(options.description)}">
<link rel="canonical" href="${url}">
<link rel="icon" href="/favicon.ico">
<link rel="alternate" type="application/rss+xml" title="${escape(TITLE)}" href="/blog/feed.xml">
<meta property="og:site_name" content="${escape(TITLE)}">
<meta property="og:type" content="${options.published ? "article" : "website"}">
<meta property="og:title" content="${escape(options.title)}">
<meta property="og:description" content="${escape(options.description)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${image}">
${options.published ? `<meta property="article:published_time" content="${options.published}">\n` : ""}<style>${STYLE}</style>
</head>
<body>
<header lang="en">
<a href="/blog/" tabindex="-1" aria-hidden="true"><img src="/blog/images/portrait.webp" width="80" height="80" alt=""></a>
<${name} class="site-title"><a href="/blog/">${escape(TITLE)}</a></${name}>
<p class="tagline">${escape(TAGLINE)}</p>
<nav><a href="/blog/">Home</a><a href="/">Agilefant</a></nav>
</header>
<main>
${options.body}
</main>
<footer lang="en"><a href="/blog/feed.xml">RSS feed</a> · <a href="/">Agilefant</a></footer>
</body>
</html>
`;
}

function commentList(comments: BlogComment[], replyTo?: number): string {
  const here = comments.filter((c) => c.replyTo === replyTo);
  if (here.length === 0) return "";
  return `<ol>${here
    .map(
      (c) =>
        `<li id="comment-${c.id}"><p class="comment-by"><b>${escape(c.name)}</b> · <time datetime="${c.date}">${longDate(c.date, "en")}</time></p>${c.html}${commentList(comments, c.id)}</li>`,
    )
    .join("\n")}</ol>`;
}

function postPage(post: BlogPost, newer: BlogPost | undefined, older: BlogPost | undefined, comments: BlogComment[]): string {
  const neighbour = (p: BlogPost | undefined, label: string) =>
    p ? `<a class="more" href="${p.path}"><small>${label}</small>${escape(p.title)}</a>` : "";
  return page({
    title: `${post.title} – ${TITLE}`,
    description: opening(post, 200),
    path: post.path,
    lang: post.lang,
    image: firstImage(post),
    published: post.date,
    body: `<article>
<h1 class="title">${escape(post.title)}</h1>
${meta(post)}
<div class="content">
${post.html}
</div>
${post.tags.length ? `<p class="tags" lang="en">Tags: ${escape(post.tags.join(", "))}</p>` : ""}
</article>
${comments.length ? `<section class="comments" lang="en"><h2>${comments.length} comment${comments.length === 1 ? "" : "s"}</h2>${commentList(comments)}</section>` : ""}
<div class="neighbours" lang="en">${neighbour(older, "Older")}${neighbour(newer, "Newer")}</div>`,
  });
}

function frontPage(posts: BlogPost[]): string {
  return page({
    title: `${TITLE} – ${TAGLINE}`,
    description: TAGLINE,
    path: "/blog/",
    lang: "en",
    onFrontPage: true,
    body: `${contents(posts)}\n${posts
      .map((post, i) => {
        const image = firstImage(post);
        return `<article class="excerpt" lang="${post.lang}">
<h2 class="title"><a href="${post.path}">${escape(post.title)}</a></h2>
${meta(post)}
${image ? `<a href="${post.path}" tabindex="-1" aria-hidden="true"><img src="${image}" alt=""${i > 1 ? ' loading="lazy"' : ""}></a>` : ""}
<p>${escape(opening(post, 320))}</p>
<a class="more" href="${post.path}" lang="en" aria-label="Read more: ${escape(post.title)}">Read more</a>
</article>`;
      })
      .join("\n")}`,
  });
}

/** Every post by month and title, newest first: the front page's table of contents. */
function contents(posts: BlogPost[]): string {
  const month = (date: string) =>
    new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", { year: "numeric", month: "short", timeZone: "UTC" });
  return `<nav class="contents" aria-labelledby="contents">
<h2 id="contents">Contents</h2>
<ol>
${posts
  .map((p) => `<li><time datetime="${p.date}">${month(p.date)}</time><a href="${p.path}" lang="${p.lang}">${escape(p.title)}</a></li>`)
  .join("\n")}
</ol>
</nav>`;
}

/** The feed, whole posts in it, with addresses a reader elsewhere can follow. */
function feed(posts: BlogPost[]): string {
  const absolute = (html: string) => html.replace(/(\s(?:src|href)=")\//g, `$1${SITE}/`);
  const items = posts.map(
    (p) => `<item>
<title>${escape(p.title)}</title>
<link>${SITE}${p.path}</link>
<guid>${SITE}${p.path}</guid>
<pubDate>${new Date(`${p.date}T00:00:00Z`).toUTCString()}</pubDate>
<description>${escape(absolute(p.html))}</description>
</item>`,
  );
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
<title>${escape(TITLE)}</title>
<link>${SITE}/blog/</link>
<atom:link href="${SITE}/blog/feed.xml" rel="self" type="application/rss+xml"/>
<description>${escape(TAGLINE)}</description>
<language>en</language>
${items.join("\n")}
</channel>
</rss>
`;
}

function sitemap(posts: BlogPost[]): string {
  const urls = ["/blog/", ...posts.map((p) => p.path)].map((p) => `<url><loc>${SITE}${p}</loc></url>`);
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join("\n")}
</urlset>
`;
}

/** Every file of the blog but its pictures, by its place in the built site. */
export function renderBlog(root: string): Map<string, string> {
  const posts = loadPosts(root);
  const comments = JSON.parse(readFileSync(join(root, "blog", "comments.json"), "utf8")) as Record<string, BlogComment[]>;
  const files = new Map<string, string>();
  files.set("blog/index.html", frontPage(posts));
  posts.forEach((post, i) =>
    files.set(`${post.path.slice(1)}index.html`, postPage(post, posts[i - 1], posts[i + 1], comments[post.slug] ?? [])),
  );
  files.set("blog/feed.xml", feed(posts));
  files.set("blog/sitemap.xml", sitemap(posts));
  return files;
}
