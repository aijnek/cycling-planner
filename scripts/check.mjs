// 実行せずに見つけられる誤りを確かめる (CI と手元の npm run check で使う)
//   1. JavaScript の構文 (サーバーのファイル、public/ のモジュール、HTML に直接書いたスクリプト)
//   2. HTML が読み込むファイル (/vendor/... など、/ から始まる src と href) がリポジトリにあるか
// 誤りがあれば一覧を出して終了コード 1 で止める。
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import vm from "node:vm";

const root = join(import.meta.dirname, "..");
const errors = [];
const skip = new Set(["node_modules", "vendor", ".git", "brouter", "features", "video"]);

function walk(dir, ext) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return skip.has(e.name) ? [] : walk(p, ext);
    return e.name.endsWith(ext) ? [p] : [];
  });
}

function nodeCheck(file, label = relative(root, file)) {
  try {
    execFileSync(process.execPath, ["--check", file], { stdio: "pipe" });
  } catch (e) {
    errors.push(`${label}: 構文の誤り\n${String(e.stderr).trim()}`);
  }
}

// 1. .js / .mjs ファイル (package.json が type: module なので ES モジュールとして確かめる)
const jsFiles = [...walk(root, ".js"), ...walk(root, ".mjs")];
for (const f of jsFiles) nodeCheck(f);

// 2. HTML の中のスクリプトと、読み込むファイル
const tmp = mkdtempSync(join(tmpdir(), "route-prep-check-"));
const htmlFiles = [...walk(join(root, "public"), ".html"), ...walk(join(root, "site"), ".html")];
for (const html of htmlFiles) {
  const name = relative(root, html);
  const text = readFileSync(html, "utf8");
  const base = name.startsWith("site/") ? join(root, "site") : join(root, "public");

  for (const [i, m] of [...text.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)].entries()) {
    const [whole, attrs, body] = m;
    if (/\bsrc=/.test(attrs) || !body.trim()) continue;
    const line = text.slice(0, m.index).split("\n").length;
    // 誤りの行番号が HTML の行番号と合うように、スクリプトの前の行の分だけ空行を足す
    const code = "\n".repeat(text.slice(0, m.index + whole.indexOf(">") + 1).split("\n").length - 1) + body;
    const label = `${name} の ${line} 行目のスクリプト`;
    if (/type=["']?module/.test(attrs)) {
      const file = join(tmp, `inline-${i}.mjs`);
      writeFileSync(file, code);
      nodeCheck(file, label);
    } else if (!/type=/.test(attrs) || /type=["']?text\/javascript/.test(attrs)) {
      try {
        new vm.Script(code, { filename: label });
      } catch (e) {
        errors.push(`${label}: 構文の誤り\n${String(e.stack).split("\n    at ")[0].trim()}`);
      }
    }
  }

  for (const [, url] of text.matchAll(/\b(?:src|href)=["'](\/[^"'#?]*)/g)) {
    if (url === "/" || url.startsWith("//") || url.startsWith("/api/")) continue;
    // 紹介ページの動画 (site/media/) は git に入れずデプロイのときに置くので確かめない
    if (url.startsWith("/media/")) continue;
    const target = join(base, url.endsWith("/") ? `${url}index.html` : url);
    if (!existsSync(target) && !existsSync(join(root, "public", url))) errors.push(`${name}: ${url} がありません`);
  }
}
rmSync(tmp, { recursive: true, force: true });

if (errors.length) {
  console.error(errors.join("\n\n"));
  console.error(`\n${errors.length} 件の誤りがありました`);
  process.exit(1);
}
console.log(`構文と読み込み先を確かめました (JavaScript ${jsFiles.length} 個、HTML ${htmlFiles.length} 個)`);
