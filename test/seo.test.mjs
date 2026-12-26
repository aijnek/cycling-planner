// 検索エンジンとAIに向けたファイル (robots.txt、sitemap.xml、llms.txt、構造化データ) が、ページの中身と食い違っていないかを確かめる
import test from "node:test";
import assert from "node:assert/strict";
import { readFile, access } from "node:fs/promises";

const read = (path) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
const unescape = (s) => s.replace(/&nbsp;/g, "\u00a0").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
const jsonLd = (html) => [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));

// 本番のURLを、手元のファイル (public/、/about/ の下は site/) に置き換える
function fileFor(url) {
  const path = new URL(url).pathname;
  if (path === "/") return "public/index.html";
  if (path.startsWith("/about/")) return `site/${path.slice("/about/".length) || "index.html"}`;
  return `public${path}`;
}

test("sitemap.xml のページがすべてあり、robots.txt から指している", async () => {
  const urls = [...(await read("public/sitemap.xml")).matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]);
  assert.ok(urls.length > 0);
  for (const url of urls) {
    assert.match(url, /^https:\/\/routeprep\.app\//);
    await access(new URL(`../${fileFor(url)}`, import.meta.url));
    // 各ページの正規URLはサイトマップのURLと同じにする
    assert.match(await read(fileFor(url)), new RegExp(`<link rel="canonical" href="${url}">`), url);
  }
  assert.match(await read("public/robots.txt"), /^Sitemap: https:\/\/routeprep\.app\/sitemap\.xml$/m);
});

test("llms.txt のリンクはサイトマップのページか外部のページ", async () => {
  const sitemap = await read("public/sitemap.xml");
  for (const [, url] of (await read("public/llms.txt")).matchAll(/\]\((https:\/\/[^)]+)\)/g)) {
    if (url.startsWith("https://routeprep.app/")) assert.ok(sitemap.includes(`<loc>${url}</loc>`), url);
  }
});

test("紹介ページの FAQPage は、よくある質問の表示と同じ文", async () => {
  const html = await read("site/index.html");
  const shown = [...html.matchAll(/<details>\s*<summary>(.*?)<\/summary>\s*<p>(.*?)<\/p>\s*<\/details>/gs)]
    .map(([, q, a]) => [unescape(q), unescape(a)]);
  const faq = jsonLd(html).find((d) => d["@type"] === "FAQPage");
  assert.deepEqual(faq.mainEntity.map((e) => [e.name, e.acceptedAnswer.text]), shown);
  const app = jsonLd(html).find((d) => d["@type"] === "WebApplication");
  assert.equal(app.url, "https://routeprep.app/");
});

test("アプリのトップにサイト名の構造化データがある", async () => {
  const site = jsonLd(await read("public/index.html")).find((d) => d["@type"] === "WebSite");
  assert.equal(site.name, "Route Prep");
  assert.equal(site.url, "https://routeprep.app/");
});
