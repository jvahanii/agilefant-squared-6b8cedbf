/**
 * Dr. Agilefant's Blog at /blog is made from the files in blog/posts when the
 * site is built, and nothing else looks at those files until it is live. A post
 * added with a wrong name, a missing picture or a link into the old WordPress
 * blog should fail here instead.
 */
import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { loadPosts, parsePost, renderBlog } from "../../blog/blog";

const root = process.cwd();
const posts = loadPosts(root);
const files = renderBlog(root);
const pages = [...files].filter(([name]) => name.endsWith(".html"));
const parse = (html: string) => new DOMParser().parseFromString(html, "text/html");

describe("the blog", () => {
  it("has a page for every post, at the address it had on WordPress after /blog", () => {
    expect(posts.length).toBeGreaterThanOrEqual(16);
    expect(files.has("blog/2026/04/14/agilefant-rides-again/index.html")).toBe(true);
    expect(files.has("blog/2018/01/26/top-ten-lean-and-agile-presentations-on-youtube/index.html")).toBe(true);
    for (const post of posts) expect(files.has(`${post.path.slice(1)}index.html`), post.path).toBe(true);
  });

  it("lists every post on its front page, in the feed and in the sitemap, newest first", () => {
    const listed = [...parse(files.get("blog/index.html")!).querySelectorAll("h2.title a")].map((a) => a.getAttribute("href"));
    expect(listed).toEqual(posts.map((p) => p.path));
    expect([...posts].sort((a, b) => b.date.localeCompare(a.date)).map((p) => p.path)).toEqual(listed);
    for (const post of posts) {
      expect(files.get("blog/feed.xml")).toContain(`<link>https://agilefant.org${post.path}</link>`);
      expect(files.get("blog/sitemap.xml")).toContain(`<loc>https://agilefant.org${post.path}</loc>`);
    }
  });

  it("opens with a table of contents: every post once, newest first", () => {
    const page = parse(files.get("blog/index.html")!);
    const links = [...page.querySelectorAll("main nav.contents a")];
    expect(links.map((a) => a.getAttribute("href"))).toEqual(posts.map((p) => p.path));
    expect(links.map((a) => a.textContent)).toEqual(posts.map((p) => p.title));
    expect(page.querySelector("main")?.firstElementChild?.className).toBe("contents");
  });

  it("makes a feed and a sitemap that are well-formed XML", () => {
    for (const name of ["blog/feed.xml", "blog/sitemap.xml"]) {
      const xml = new DOMParser().parseFromString(files.get(name)!, "application/xml");
      expect(xml.querySelector("parsererror"), name).toBeNull();
    }
  });

  it("shows only pictures of its own, each of them there", () => {
    for (const [name, html] of pages) {
      for (const img of parse(html).querySelectorAll("img")) {
        const src = img.getAttribute("src")!;
        expect(src, name).toMatch(/^\/blog\/images\//);
        expect(existsSync(join(root, "public", src)), `${name}: ${src}`).toBe(true);
      }
    }
  });

  it("links to its own posts here, not on WordPress, and only to posts there are", () => {
    for (const [name, html] of pages) {
      for (const a of parse(html).querySelectorAll("a[href]")) {
        const href = a.getAttribute("href")!;
        expect(href, name).not.toMatch(/^https?:\/\/(www\.)?(dragilefant\.com|dragilefantcom\.wordpress|wordpress\.com\/post|wp\.me)/);
        if (!href.startsWith("/blog/") || href.endsWith(".xml")) continue;
        expect(files.has(`${href.slice(1).split("#")[0]}index.html`), `${name}: ${href}`).toBe(true);
      }
    }
  });

  it("is where the portfolio page's blog links lead, every post among them", () => {
    const portfolio = parse(readFileSync(join(root, "public", "portfolio.html"), "utf8"));
    const hrefs = [...portfolio.querySelectorAll("a[href]")].map((a) => a.getAttribute("href")!);
    expect(hrefs.filter((h) => h.includes("dragilefant.com"))).toEqual([]);
    const toBlog = hrefs.filter((h) => h.startsWith("/blog/"));
    for (const href of toBlog) expect(files.has(`${href.slice(1)}index.html`), href).toBe(true);
    expect(toBlog).toEqual(expect.arrayContaining(posts.filter((p) => p.date < "2026-12-28").map((p) => p.path)));
  });

  it("runs no script: the site's policy would block it", () => {
    for (const [name, html] of pages) {
      const page = parse(html);
      expect(page.querySelector("script, iframe"), name).toBeNull();
      expect([...page.querySelectorAll("*")].flatMap((e) => [...e.attributes]).filter((a) => a.name.startsWith("on")), name).toEqual([]);
    }
  });

  it("keeps the comments under their posts, answers inside what they answer", () => {
    const page = parse(files.get("blog/2020/03/11/safe-with-vanilla-jira-reloaded/index.html")!);
    expect(page.querySelector(".comments h2")?.textContent).toBe("3 comments");
    expect(page.querySelectorAll("#comment-505 #comment-506")).toHaveLength(1);
    const shown = pages.reduce((n, [, html]) => n + parse(html).querySelectorAll(".comments li").length, 0);
    expect(shown).toBe(13);
  });

  it("says what is wrong with a post file it cannot use", () => {
    expect(() => parsePost("my post.html", "---\ntitle: A\n---\n<p>x</p>")).toThrow(/name it like/);
    expect(() => parsePost("2027-01-02-a.html", "<p>x</p>")).toThrow(/title/);
    expect(parsePost("2027-01-02-a.html", "---\r\ntitle: A: b & c\r\ntags: x, y\r\n---\r\n<p>x</p>")).toMatchObject({
      title: "A: b & c",
      tags: ["x", "y"],
      lang: "en",
      path: "/blog/2027/01/02/a/",
    });
  });
});
