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
 * for one that is missing. `*` matches within one name, and a pattern gives
 * only the files it matches. A link is never followed: the Dev has a shell
 * and could point one out of its folder.
 */
export const READ_FILES_SCRIPT = `
const fs = require("node:fs"), path = require("node:path");
const root = "/agent";
const fits = (pattern, name) => {
  const parts = pattern.split("*"), last = parts[parts.length - 1];
  if (!name.startsWith(parts[0]) || name.length < parts[0].length + last.length) return false;
  let at = parts[0].length;
  for (const part of parts.slice(1, -1)) {
    const found = name.indexOf(part, at);
    if (found < 0) return false;
    at = found + part.length;
  }
  return name.endsWith(last) && at <= name.length - last.length;
};
const isDir = (rel) => { try { return fs.lstatSync(path.join(root, rel)).isDirectory(); } catch { return false; } };
const expand = (pattern) => {
  const segments = pattern.split("/");
  let found = [""];
  for (const [i, segment] of segments.entries()) {
    const lastSegment = i === segments.length - 1, next = [];
    for (const dir of found) {
      const join = (name) => (dir ? dir + "/" + name : name);
      if (!segment.includes("*")) { next.push(join(segment)); continue; }
      if (!isDir(dir)) continue;
      for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1)))
        if ((lastSegment ? entry.isFile() : entry.isDirectory()) && fits(segment, entry.name)) next.push(join(entry.name));
    }
    found = next;
  }
  return found;
};
const readText = (rel, maxBytes) => {
  const full = path.join(root, rel);
  if (!full.startsWith(root + "/")) return null;
  try {
    if (!fs.lstatSync(full).isFile()) return null;
    const fd = fs.openSync(full, "r"), buffer = Buffer.alloc(maxBytes);
    const text = buffer.subarray(0, fs.readSync(fd, buffer, 0, maxBytes, 0)).toString("utf8");
    fs.closeSync(fd);
    return text;
  } catch { return null; }
};
const run = (input) => {
  const { paths, maxBytes } = JSON.parse(input), out = {};
  for (const wanted of paths) {
    if (!wanted.includes("*")) { out[wanted] = readText(wanted, maxBytes); continue; }
    for (const rel of expand(wanted)) {
      const text = readText(rel, maxBytes);
      if (text !== null) out[rel] = text;
    }
  }
  process.stdout.write(JSON.stringify(out));
};
${READ_INPUT}`;
