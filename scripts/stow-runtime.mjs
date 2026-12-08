// The media runtime is build output, never source: next has copied public/__shipsite
// into dist/__shipsite, so the copy under public/ is removed (it is git-ignored too).
import { existsSync, rmSync } from "node:fs";

const inDist = "dist/__shipsite/media/ready.json";
if (existsSync(inDist)) {
  rmSync("public/__shipsite", { recursive: true, force: true });
  console.log("stow-runtime: runtime lives in dist/__shipsite/media; public/__shipsite removed");
} else {
  rmSync("public/__shipsite", { recursive: true, force: true });
  console.log("stow-runtime: no runtime in dist; public/__shipsite removed");
}
