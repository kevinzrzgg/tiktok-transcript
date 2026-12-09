#!/usr/bin/env node
// Links the event beacon (lib/analytics.ts, written by emit-static-assets.mjs as
// public/__shipsite/static/beacon.<hash>.js) in the <head> of every built HTML
// page, so it ships with the HTML and page_view goes out as the page loads.
//
// Runs as a postbuild step. A <script> tag is not admitted in authored JSX, so
// the tag is added here, to dist/ only. A page that already carries it is left
// alone; a build with no beacon file links nothing (never an unhashed script).
import { readFile, readdir, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";

const TAG_ID = "shipsite-events";

export async function linkEventBeacon(root = ".", dist = "dist") {
  let manifest;
  try {
    manifest = JSON.parse(await readFile(join(root, "lib", "static-assets.json"), "utf8"));
  } catch {
    console.warn("link-event-beacon: skipped (no static-assets.json)");
    return 0;
  }
  const href = Object.values(manifest).find((path) => /^\/__shipsite\/static\/beacon\.[0-9a-f]{16}\.js$/.test(path));
  if (typeof href !== "string") {
    console.warn("link-event-beacon: skipped (no beacon file in the manifest)");
    return 0;
  }
  const tag = `<script id="${TAG_ID}" src="${href}"></script>`;
  let linked = 0;
  const walk = async (dir) => {
    for (const entry of await readdir(dir)) {
      const path = join(dir, entry);
      if ((await stat(path)).isDirectory()) await walk(path);
      else if (entry.endsWith(".html")) {
        const html = await readFile(path, "utf8");
        if (html.includes(`id="${TAG_ID}"`)) continue;
        const head = /<head[^>]*>/i.exec(html);
        if (!head) continue;
        await writeFile(path, `${html.slice(0, head.index + head[0].length)}${tag}${html.slice(head.index + head[0].length)}`);
        linked += 1;
      }
    }
  };
  await walk(join(root, dist));
  console.log(`link-event-beacon: ${linked} page${linked === 1 ? "" : "s"} link ${href}`);
  return linked;
}

if (process.argv[1] && /link-event-beacon\.mjs$/.test(process.argv[1])) {
  try {
    await linkEventBeacon(process.argv[2] ?? ".");
  } catch (error) {
    // Never block a build on this step.
    console.warn(`link-event-beacon: skipped (${error?.message ?? error})`);
  }
}
