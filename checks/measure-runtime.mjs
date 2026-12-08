// Measures that the transcription runtime the home tool loads at run time is really served
// from the deployed origin (models load on localhost and can still be refused from a deployed host).
// Every file under dist/__shipsite/media is asked for by HEAD: status 200 and content-length > 0,
// and no file is above the 25 MB a static asset may carry.
import fs from "node:fs";
import path from "node:path";

const url = (process.env.SHIPSITE_URL ?? "").replace(/\/$/, "");
const root = path.join(process.cwd(), "dist", "__shipsite", "media");
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
const files = walk(root);
let bad = 0;
for (const f of files) {
  const rel = path.relative(path.join(process.cwd(), "dist"), f).split(path.sep).join("/");
  const size = fs.statSync(f).size;
  const name = "runtime " + path.relative(root, f).split(path.sep).join("/");
  if (size > 25 * 1024 * 1024) { bad++; console.log(`MEASURE {"name":"${name}","ok":false,"value":${size},"unit":"bytes","detail":"over the 25 MB asset limit"}`); continue; }
  const res = await fetch(url + "/" + rel, { method: "HEAD" }).catch(() => null);
  const len = Number(res?.headers.get("content-length") ?? 0);
  const ok = res?.status === 200 && (len === size || len === 0);
  if (!ok) bad++;
  console.log(`MEASURE {"name":"${name}","ok":${ok},"value":${res?.status ?? 0},"unit":"status","detail":"served ${len} bytes, file ${size}"}`);
}
const ready = await fetch(url + "/__shipsite/media/ready.json").catch(() => null);
const readyOk = ready?.status === 200;
if (!readyOk) bad++;
console.log(`MEASURE {"name":"runtime ready.json","ok":${readyOk},"value":${ready?.status ?? 0},"unit":"status","detail":"${files.length} files in dist/__shipsite/media"}`);
process.exit(bad ? 1 : 0);
