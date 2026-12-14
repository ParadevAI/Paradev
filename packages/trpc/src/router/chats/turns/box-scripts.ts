/** The env variable a script's input is in, where its caller has no stdin to give. */
export const BOX_SCRIPT_INPUT_ENV = "DEV_BOX_SCRIPT_INPUT";

/** Node scripts that work on a Dev's folder from inside a container or sandbox. Each takes JSON on stdin, or in an env variable. */
const READ_INPUT = `
if (process.env.${BOX_SCRIPT_INPUT_ENV}) run(process.env.${BOX_SCRIPT_INPUT_ENV});
else { let input = ""; process.stdin.on("data", (d) => (input += d)).on("end", () => run(input)); }`;

/**
 * Removes paths under `/agent`. `*` matches within one name, and a path that
 * leaves the folder is refused.
 */
export const REMOVE_FILES_SCRIPT = `
const fs = require("node:fs"), path = require("node:path");
const run = (input) => {
  for (const rel of JSON.parse(input)) {
    const full = path.join("/agent", rel);
    if (!full.startsWith("/agent/")) throw new Error("path escapes /agent: " + rel);
    const dir = path.dirname(full), name = path.basename(full);
    if (!name.includes("*")) { fs.rmSync(full, { force: true }); continue; }
    if (!fs.existsSync(dir)) continue;
    const parts = name.split("*");
    const fits = (entry) => {
      let at = 0;
      for (const [i, part] of parts.entries()) {
        const found = i === 0 ? (entry.startsWith(part) ? 0 : -1) : entry.indexOf(part, at);
        if (found < 0) return false;
        at = found + part.length;
      }
      return entry.endsWith(parts[parts.length - 1]);
    };
    for (const entry of fs.readdirSync(dir)) if (fits(entry)) fs.rmSync(path.join(dir, entry), { force: true });
  }
};
${READ_INPUT}`;

/**
 * Prints the text of files under `/agent` as JSON, each cut at a size, null
 * for one that is missing. A link is never followed: the Dev has a shell and
 * could point one out of its folder.
 */
export const READ_FILES_SCRIPT = `
const fs = require("node:fs"), path = require("node:path");
const run = (input) => {
  const { paths, maxBytes } = JSON.parse(input), out = {};
  for (const rel of paths) {
    const full = path.join("/agent", rel);
    out[rel] = null;
    if (!full.startsWith("/agent/")) continue;
    try {
      if (!fs.lstatSync(full).isFile()) continue;
      const fd = fs.openSync(full, "r"), buffer = Buffer.alloc(maxBytes);
      out[rel] = buffer.subarray(0, fs.readSync(fd, buffer, 0, maxBytes, 0)).toString("utf8");
      fs.closeSync(fd);
    } catch {}
  }
  process.stdout.write(JSON.stringify(out));
};
${READ_INPUT}`;
