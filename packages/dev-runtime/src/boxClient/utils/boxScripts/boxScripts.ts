/** The env variable a script reads its JSON input from. */
export const SCRIPT_INPUT_ENV = "DEV_BOX_INPUT";
/** The file a script reads its JSON input from instead, for an input too large for an env variable. */
export const SCRIPT_INPUT_FILE_ENV = "DEV_BOX_INPUT_FILE";
/** The env a job's command gets on top of the box's, given to its watcher only. */
export const JOB_ENV = "DEV_BOX_JOB_ENV";

export const MAX_CHUNK_BYTES = 256 * 1024;
export const MAX_WAIT_MS = 20_000;
/** The most lines one matched event holds. Past it, lines wait for the next window or stay in the log. */
export const MAX_MATCHED_LINES = 20;
/** A monitor sends its matched lines at most this often. */
export const MATCH_INTERVAL_MS = 5_000;
/** A report the API did not take is sent again after this, then after five times this. */
export const REPORT_RETRY_MS = 1_000;
/** How long a stopped command has to end after SIGTERM, before SIGKILL. */
export const KILL_GRACE_MS = 3_000;
/** Box env that sets the watcher's waits, for tests: `DEV_BOX_*` never reaches a command. */
export const WATCHER_TIMING_ENV = {
	matchIntervalMs: "DEV_BOX_MATCH_INTERVAL_MS",
	reportRetryMs: "DEV_BOX_REPORT_RETRY_MS",
	killGraceMs: "DEV_BOX_KILL_GRACE_MS",
} as const;

/**
 * The start of every script: reads the input, runs `main`'s handler and
 * prints one JSON line, `{result}` or `{error: {code, message}}`.
 */
const PRELUDE = `
"use strict";
const fs = require("node:fs"), path = require("node:path");
class Fail extends Error { constructor(code, message) { super(message); this.code = code; } }
const ERRNO = { ENOENT: "NOT_FOUND", EISDIR: "BAD_REQUEST", ENOTDIR: "BAD_REQUEST", EEXIST: "BAD_REQUEST", EACCES: "FORBIDDEN", EPERM: "FORBIDDEN" };
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const readInput = () => {
  const file = process.env.${SCRIPT_INPUT_FILE_ENV};
  if (!file) return JSON.parse(process.env.${SCRIPT_INPUT_ENV} || "{}");
  const raw = fs.readFileSync(file, "utf8");
  fs.rmSync(file, { force: true });
  return JSON.parse(raw);
};
const main = (handler) =>
  Promise.resolve()
    .then(() => handler(readInput()))
    .then(
      (result) => process.stdout.write(JSON.stringify({ result: result === undefined ? null : result }) + "\\n"),
      (err) => process.stdout.write(JSON.stringify({ error: {
        code: err instanceof Fail ? err.code : ERRNO[err && err.code] || "INTERNAL",
        message: err instanceof Error ? err.message : String(err),
      } }) + "\\n"),
    );
const absolute = (input, wanted) => {
  if (typeof wanted !== "string" || wanted.trim() === "") throw new Fail("BAD_REQUEST", "No path given.");
  return path.resolve(input.cwd, wanted.trim());
};
`;

/**
 * A job's files, all in the box's temp folder and gone with the box. In
 * `jobs/<session>/`: `<id>.json` (what was asked; made once, so a second
 * start finds it), `<id>.log` (the output), `<id>.exit.json` (how it ended)
 * and `j_<hash>.alias` (the id pdev derives from the call, holding the job's
 * id). In `temp/<id>/`: `pid.json` (the watcher's lock and pids), `stop` (a
 * stop asked), `command.sh` (a command too large for one argument) and `matched-<n>.json` (a monitor's lines not yet taken by the API).
 */
const JOBS = `
const readJson = (file) => { try { return JSON.parse(fs.readFileSync(file, "utf8")); } catch { return null; } };
const writeJson = (file, value) => {
  const temp = file + ".tmp-" + process.pid + "-" + Math.random().toString(36).slice(2);
  fs.writeFileSync(temp, JSON.stringify(value), { mode: 0o600 });
  fs.renameSync(temp, file);
};
const safe = (value) => String(value).replace(/[^A-Za-z0-9_-]/g, "_");
const jobFiles = (input, sessionId, wanted) => {
  const dir = path.join(input.jobs, safe(sessionId));
  let jobId = String(wanted);
  if (/^j_[0-9a-f]{20}$/.test(jobId)) { try { jobId = fs.readFileSync(path.join(dir, jobId + ".alias"), "utf8").trim(); } catch {} }
  const live = path.join(input.temp, safe(jobId));
  const id = safe(jobId);
  return {
    dir, live, jobId,
    meta: path.join(dir, id + ".json"),
    log: path.join(dir, id + ".log"),
    exit: path.join(dir, id + ".exit.json"),
    pid: path.join(live, "pid.json"),
    stop: path.join(live, "stop"),
  };
};
const LAUNCH_MS = 30000;
const END_GRACE_MS = 60000;
const isWatcher = (pid, files) => {
  try { process.kill(pid, 0); } catch (err) { if (err.code !== "EPERM") return false; }
  try { return fs.readFileSync("/proc/" + pid + "/environ", "utf8").includes(files.jobId); } catch { return true; }
};
const jobState = (files) => {
  const meta = readJson(files.meta);
  if (!meta) return null;
  const ended = readJson(files.exit);
  if (ended) return { meta, status: ended.status, exitCode: ended.exitCode, endedAt: ended.endedAt };
  const pids = readJson(files.pid);
  const age = Date.now() - Date.parse(meta.startedAt);
  const up = pids ? isWatcher(pids.watcher, files) : age < LAUNCH_MS;
  const overdue = age > meta.maxRuntimeMs + END_GRACE_MS;
  return { meta, status: up && !overdue ? "running" : "lost", exitCode: null, endedAt: null };
};
const sizeOf = (file) => { try { return fs.statSync(file).size; } catch { return 0; } };
const readBytes = (file, from, to) => {
  if (to <= from) return Buffer.alloc(0);
  const fd = fs.openSync(file, "r");
  try {
    const buffer = Buffer.alloc(to - from);
    return buffer.subarray(0, fs.readSync(fd, buffer, 0, buffer.length, from));
  } finally { fs.closeSync(fd); }
};
const stopJob = (files, state) => {
  if (state.status !== "running") return state.status;
  fs.mkdirSync(files.live, { recursive: true, mode: 0o700 });
  fs.writeFileSync(files.stop, "killed");
  const pids = readJson(files.pid);
  if (pids && pids.command) { try { process.kill(-pids.command, "SIGTERM"); } catch {} }
  return "killed";
};
const sessionJobs = (input, sessionId) => {
  const dirs = sessionId ? [path.join(input.jobs, safe(sessionId))] : (() => { try { return fs.readdirSync(input.jobs).map((name) => path.join(input.jobs, name)); } catch { return []; } })();
  const found = [];
  for (const dir of dirs) {
    let names = [];
    try { names = fs.readdirSync(dir); } catch {}
    for (const name of names) {
      if (!name.endsWith(".json") || name.endsWith(".exit.json") || name.includes(".tmp-")) continue;
      const meta = readJson(path.join(dir, name));
      if (!meta || (sessionId && meta.sessionId !== sessionId)) continue;
      const files = jobFiles(input, meta.sessionId, meta.jobId);
      const state = jobState(files);
      if (state) found.push({ files, state });
    }
  }
  return found.sort((a, b) => a.state.meta.startedAt.localeCompare(b.state.meta.startedAt));
};
`;

const script = (...parts: string[]) => parts.join("\n");

/** `{path}`: what is there, without following a link at the end of it into a missing place. */
export const STAT_SCRIPT = script(
	PRELUDE,
	`main((input) => {
  try {
    const info = fs.statSync(absolute(input, input.path));
    return { exists: true, isFile: info.isFile(), isDirectory: info.isDirectory(), size: info.size, mtimeMs: info.mtimeMs };
  } catch (err) {
    if (err instanceof Fail) throw err;
    if (err.code === "ENOENT" || err.code === "ENOTDIR") return { exists: false };
    throw err;
  }
});`,
);

/** `{path}`: a folder's entries; a link counts as the folder it points to. */
export const READDIR_SCRIPT = script(
	PRELUDE,
	`main((input) => {
  const dir = absolute(input, input.path);
  return fs.readdirSync(dir, { withFileTypes: true }).map((entry) => {
    let isDirectory = entry.isDirectory();
    if (entry.isSymbolicLink()) { try { isDirectory = fs.statSync(path.join(dir, entry.name)).isDirectory(); } catch {} }
    return { name: entry.name, isDirectory };
  });
});`,
);

/**
 * `{agentDir?, chatId?, maxBytes, largest, maxSkills}`: the text of the files a prompt is made of, each
 * cut at `maxBytes`: `AGENTS.md`, the rules of `chatId` or of every chat, `memory/you.md`, and each
 * `skills/<name>/SKILL.md`. Files over `largest` are named in `tooLarge` and not read.
 */
export const AGENT_FILES_SCRIPT = script(
	PRELUDE,
	`main((input) => {
  const root = input.agentDir || input.agent;
  const found = (read, missing) => {
    try { return read(); } catch (err) {
      if (err.code === "ENOENT" || err.code === "ENOTDIR") return missing;
      throw err;
    }
  };
  const names = (dir) => found(() => fs.readdirSync(path.join(root, dir)), []).sort();
  const isFolder = (rel) => found(() => fs.statSync(path.join(root, rel)).isDirectory(), false);
  const rules = input.chatId ? [input.chatId + ".md"] : names("rules").filter((name) => name.endsWith(".md"));
  const skills = names("skills").filter((name) => isFolder("skills/" + name)).slice(0, input.maxSkills);
  const files = [], tooLarge = [];
  for (const rel of [
    "AGENTS.md",
    ...rules.map((name) => "rules/" + name),
    "memory/you.md",
    ...skills.map((name) => "skills/" + name + "/SKILL.md"),
  ]) found(() => {
    const full = path.join(root, rel);
    const info = fs.statSync(full);
    if (!info.isFile()) return;
    if (info.size > input.largest) { tooLarge.push({ path: rel, size: info.size }); return; }
    files.push({ path: rel, content: fs.readFileSync(full).subarray(0, input.maxBytes).toString("utf8") });
  });
  return { files, tooLarge };
});`,
);

/** `{path}`: makes a folder and its parents. */
export const MKDIR_SCRIPT = script(
	PRELUDE,
	`main((input) => {
  fs.mkdirSync(absolute(input, input.path), { recursive: true });
  return { ok: true };
});`,
);

/** `{path, createParents}`: before a direct write, makes its folder and refuses a folder in its place. */
export const PREPARE_WRITE_SCRIPT = script(
	PRELUDE,
	`main((input) => {
  const file = absolute(input, input.path);
  if (input.createParents !== false) fs.mkdirSync(path.dirname(file), { recursive: true });
  else if (!fs.existsSync(path.dirname(file))) throw new Fail("NOT_FOUND", path.dirname(file) + " does not exist.");
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) throw new Fail("BAD_REQUEST", file + " is a directory.");
  return { path: file };
});`,
);

/**
 * `{jobs, temp, sessionId, jobId, command, ...}`: claims the job by making
 * its `<id>.json` once. `launch` says the caller must start its watcher; a
 * second start of the same id gets the job as it is.
 */
export const START_SCRIPT = script(
	PRELUDE,
	JOBS,
	`main((input) => {
  const files = jobFiles(input, input.sessionId, input.jobId);
  fs.mkdirSync(files.dir, { recursive: true, mode: 0o700 });
  fs.mkdirSync(files.live, { recursive: true, mode: 0o700 });
  const meta = {
    jobId: input.jobId, sessionId: input.sessionId, command: input.command, description: input.description || null,
    cwd: input.cwd, maxRuntimeMs: input.maxRuntimeMs, notify: input.notify || {}, apiUrl: input.apiUrl || null,
    startedAt: new Date().toISOString(),
  };
  const temp = files.meta + ".tmp-" + process.pid;
  fs.writeFileSync(temp, JSON.stringify(meta), { mode: 0o600 });
  try {
    fs.linkSync(temp, files.meta);
  } catch (err) {
    if (err.code !== "EEXIST") throw err;
    const state = jobState(files);
    return { launch: false, status: state ? state.status : "running", logPath: files.log };
  } finally {
    fs.rmSync(temp, { force: true });
  }
  if (input.alias) { try { fs.writeFileSync(path.join(files.dir, safe(input.alias) + ".alias"), input.jobId, { flag: "wx" }); } catch {} }
  return { launch: true, status: "running", logPath: files.log };
});`,
);

/**
 * Runs detached, one per job: runs its command in its own process group,
 * writes its output to the log, stops it at its time limit or when asked,
 * records how it ended, and reports to the API. A monitor's matching lines
 * are kept in its temp folder and reported at most every MATCH_INTERVAL_MS;
 * the API takes them with the status script.
 */
export const WATCHER_SCRIPT = script(
	PRELUDE,
	JOBS,
	`
const os = require("node:os");
const { spawn } = require("node:child_process");
const { StringDecoder } = require("node:string_decoder");
const MAX_LOG_BYTES = 50 * 1024 * 1024;
const KILL_GRACE_MS = Number(process.env.${WATCHER_TIMING_ENV.killGraceMs}) || ${KILL_GRACE_MS};
const REPORT_RETRY_MS = Number(process.env.${WATCHER_TIMING_ENV.reportRetryMs}) || ${REPORT_RETRY_MS};
const MAX_LINE_CHARS = 1000;
const MAX_MATCHED_LINES = ${MAX_MATCHED_LINES};
const MATCH_INTERVAL_MS = Number(process.env.${WATCHER_TIMING_ENV.matchIntervalMs}) || ${MATCH_INTERVAL_MS};
const input = readInput();
const files = jobFiles(input, input.sessionId, input.jobId);
const meta = readJson(files.meta);
if (!meta || readJson(files.exit)) process.exit(0);
fs.mkdirSync(files.live, { recursive: true, mode: 0o700 });
try { fs.writeFileSync(files.pid, JSON.stringify({ watcher: process.pid, command: null }), { flag: "wx", mode: 0o600 }); }
catch { process.exit(0); }
const env = { ...process.env, ...JSON.parse(process.env.${JOB_ENV} || "{}") };
for (const name of Object.keys(env)) if (name.startsWith("DEV_BOX_")) delete env[name];

let posting = Promise.resolve();
const report = (body) => {
  if (!meta.apiUrl) return;
  posting = posting.then(async () => {
    for (const delay of [0, REPORT_RETRY_MS, 5 * REPORT_RETRY_MS]) {
      if (delay) await sleep(delay);
      try {
        const res = await fetch(meta.apiUrl.replace(/\\/+$/, "") + "/jobs/" + encodeURIComponent(meta.jobId) + "/events", {
          method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(10000),
        });
        if (res.status < 500 && res.status !== 429) return;
      } catch {}
    }
  });
};

const log = fs.openSync(files.log, "a", 0o600);
let written = 0, full = false;
const append = (data) => {
  if (full) return;
  const room = MAX_LOG_BYTES - written;
  if (data.length <= room) { fs.writeSync(log, data); written += data.length; return; }
  full = true;
  fs.writeSync(log, data.subarray(0, room));
  fs.writeSync(log, "\\n[The output passed " + MAX_LOG_BYTES + " bytes. The rest is not kept.]\\n");
};

const pattern = meta.notify.linePattern ? new RegExp(meta.notify.linePattern) : null;
const decoder = new StringDecoder("utf8");
let partial = "", pending = [], lastSent = -Infinity, sendTimer = null, batch = 0;
const sendMatches = (now) => {
  if (pending.length === 0) return;
  const wait = lastSent + MATCH_INTERVAL_MS - Date.now();
  if (!now && wait > 0) {
    if (!sendTimer) sendTimer = setTimeout(() => { sendTimer = null; sendMatches(false); }, wait);
    return;
  }
  const lines = pending;
  pending = [];
  lastSent = Date.now();
  batch += 1;
  writeJson(path.join(files.live, "matched-" + String(batch).padStart(8, "0") + ".json"), { lines, capped: lines.length >= MAX_MATCHED_LINES });
  report({ event: "matched" });
};
const matchLines = (text) => {
  if (!pattern || text === "") return;
  const parts = (partial + text).split("\\n");
  partial = (parts.pop() || "").slice(-${MAX_CHUNK_BYTES});
  for (const line of parts) {
    if (pending.length >= MAX_MATCHED_LINES) break;
    if (pattern.test(line)) pending.push(line.slice(0, MAX_LINE_CHARS));
  }
  sendMatches(false);
};

const MAX_ARG_BYTES = 100 * 1024;
const asFile = () => {
  const file = path.join(files.live, "command.sh");
  fs.writeFileSync(file, meta.command, { mode: 0o600 });
  return [file];
};
const child = spawn("bash", Buffer.byteLength(meta.command) > MAX_ARG_BYTES ? asFile() : ["-c", meta.command], { cwd: meta.cwd, env, detached: true, stdio: ["ignore", "pipe", "pipe"] });
writeJson(files.pid, { watcher: process.pid, command: child.pid || null });
const onData = (data) => { append(data); if (pattern) matchLines(decoder.write(data)); };
child.stdout.on("data", onData);
child.stderr.on("data", onData);

let stoppedAs = null;
const stop = (as) => {
  if (stoppedAs) return;
  stoppedAs = as;
  try { process.kill(-child.pid, "SIGTERM"); } catch {}
  setTimeout(() => {
    try { process.kill(-child.pid, "SIGKILL"); } catch {}
    child.stdout.destroy();
    child.stderr.destroy();
  }, KILL_GRACE_MS).unref();
};
const limit = setTimeout(() => stop("timed_out"), meta.maxRuntimeMs);
const asked = setInterval(() => { if (fs.existsSync(files.stop)) stop("killed"); }, 200);
if (fs.existsSync(files.stop)) stop("killed");

let finished = false;
const finish = (status, exitCode) => {
  if (finished) return;
  finished = true;
  clearTimeout(limit);
  clearInterval(asked);
  if (sendTimer) clearTimeout(sendTimer);
  if (pattern) {
    const rest = partial + decoder.end();
    partial = "";
    if (rest !== "") matchLines(rest + "\\n");
    sendMatches(true);
  }
  fs.closeSync(log);
  writeJson(files.exit, { status, exitCode, endedAt: new Date().toISOString() });
  if (meta.notify.exit) report({ event: "exited" });
  posting.then(() => process.exit(0));
};
child.on("error", (err) => { append(Buffer.from(err.message + "\\n")); finish("failed", null); });
child.on("close", (code, signal) => {
  const as = stoppedAs || (fs.existsSync(files.stop) ? "killed" : null);
  if (as) finish(as, null);
  else if (signal) finish("failed", 128 + os.constants.signals[signal]);
  else finish(code === 0 ? "done" : "failed", code);
});
`,
);

/**
 * `{sessionId, jobId, fromOffset, waitMs, pattern}`: the job's output from
 * an offset. Waits up to `waitMs` for new output, a line that matches
 * `pattern`, or the job's end.
 */
export const OUTPUT_SCRIPT = script(
	PRELUDE,
	JOBS,
	`const logMatches = (file, pattern, size) => {
  let partial = "";
  for (let offset = 0; offset < size; offset += ${MAX_CHUNK_BYTES}) {
    const lines = (partial + readBytes(file, offset, Math.min(size, offset + ${MAX_CHUNK_BYTES})).toString("utf8")).split("\\n");
    partial = (lines.pop() || "").slice(-${MAX_CHUNK_BYTES});
    if (lines.some((line) => pattern.test(line))) return true;
  }
  return pattern.test(partial);
};
// Leaves out a last UTF-8 character whose bytes are not all here.
const wholeChars = (bytes) => {
  for (let back = 1; back <= Math.min(3, bytes.length); back++) {
    const byte = bytes[bytes.length - back];
    if ((byte & 0xc0) === 0x80) continue;
    const length = byte >= 0xf0 ? 4 : byte >= 0xe0 ? 3 : byte >= 0xc0 ? 2 : 1;
    return length > back ? bytes.subarray(0, bytes.length - back) : bytes;
  }
  return bytes;
};
main(async (input) => {
  const files = jobFiles(input, input.sessionId, input.jobId);
  const until = Date.now() + Math.min(input.waitMs || 0, ${MAX_WAIT_MS});
  const pattern = input.pattern ? new RegExp(input.pattern) : null;
  const from = Math.max(0, input.fromOffset || 0);
  for (;;) {
    const state = jobState(files);
    if (!state) throw new Fail("NOT_FOUND", "No job " + input.jobId + " in this session.");
    const size = sizeOf(files.log);
    const matched = pattern ? logMatches(files.log, pattern, size) : false;
    const end = Math.min(size, from + ${MAX_CHUNK_BYTES});
    const bytes = readBytes(files.log, from, end);
    const chunk = state.status !== "running" && end === size ? bytes : wholeChars(bytes);
    const ready = state.status !== "running" || (pattern ? matched : chunk.length > 0);
    if (ready || Date.now() >= until) {
      return {
        jobId: files.jobId, status: state.status, chunk: chunk.toString("utf8"),
        nextOffset: from + chunk.length, exitCode: state.exitCode, matched, logPath: files.log,
      };
    }
    await sleep(100);
  }
});`,
);

/** `{sessionId, jobId}`: stops a running job. Its watcher records it as killed. */
export const STOP_SCRIPT = script(
	PRELUDE,
	JOBS,
	`main((input) => {
  const files = jobFiles(input, input.sessionId, input.jobId);
  const state = jobState(files);
  if (!state) throw new Fail("NOT_FOUND", "No job " + input.jobId + " in this session.");
  return { status: stopJob(files, state) };
});`,
);

/** `{sessionId, except}`: stops the session's running jobs, except the ones named. Returns the ones it stopped. */
export const STOP_SESSION_SCRIPT = script(
	PRELUDE,
	JOBS,
	`main((input) => {
  const keep = new Set(input.except || []);
  const stopped = [];
  for (const { files, state } of sessionJobs(input, input.sessionId)) {
    if (state.status !== "running" || keep.has(state.meta.jobId)) continue;
    stopJob(files, state);
    stopped.push(state.meta.jobId);
  }
  return stopped;
});`,
);

/** `{sessionId?, status}`: the jobs, oldest first. */
export const LIST_SCRIPT = script(
	PRELUDE,
	JOBS,
	`main((input) => sessionJobs(input, input.sessionId)
  .filter(({ state }) => input.status !== "running" || state.status === "running")
  .map(({ state }) => ({
    jobId: state.meta.jobId, sessionId: state.meta.sessionId, status: state.status,
    startedAt: state.meta.startedAt, endedAt: state.endedAt, exitCode: state.exitCode,
  })));`,
);

/**
 * `{sessionId, jobId, take, tailBytes}`: how the job stands, as its own
 * files say; null for no such job. With `take`, also the monitor lines not
 * taken yet, each batch taken once. With `tailBytes`, the end of its output.
 */
export const STATUS_SCRIPT = script(
	PRELUDE,
	JOBS,
	`main((input) => {
  const files = jobFiles(input, input.sessionId, input.jobId);
  const state = jobState(files);
  if (!state) return null;
  const lines = [];
  let capped = false;
  let names = [];
  try { names = fs.readdirSync(files.live).filter((name) => /^matched-\\d+\\.json$/.test(name)).sort(); } catch {}
  if (input.take) {
    for (const name of names) {
      const claimed = path.join(files.live, name + ".taken-" + process.pid);
      try { fs.renameSync(path.join(files.live, name), claimed); } catch { continue; }
      const batch = readJson(claimed);
      fs.rmSync(claimed, { force: true });
      if (batch) { lines.push(...batch.lines); capped = capped || batch.capped; }
    }
  }
  const out = { status: state.status, exitCode: state.exitCode, endedAt: state.endedAt, lines, capped, pending: input.take ? 0 : names.length };
  if (input.tailBytes) {
    const size = sizeOf(files.log);
    out.tail = readBytes(files.log, Math.max(0, size - input.tailBytes), size).toString("utf8");
  }
  return out;
});`,
);
