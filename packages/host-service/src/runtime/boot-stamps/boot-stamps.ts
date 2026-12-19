import {
	appendFileSync,
	closeSync,
	openSync,
	readFileSync,
	readSync,
	statSync,
	writeFileSync,
} from "node:fs";
import {
	BOOT_PHASE_FAMILIES,
	type BootPhase,
	type BootStamp,
	parseBootStamps,
} from "@superset/shared/sandbox/boot-stamps";
import { type BoxLogEmit, boxLog } from "../box-logs";

export interface SandboxBootReport {
	/** The current boot's stamps in order, starting at its `boot.start`. */
	stamps: BootStamp[];
	runtime: {
		node: string;
		hostService: string;
	};
	/** The bundle the box is on (`current.bundle-hash`), null before the first boot. */
	bundle: string | null;
	/** Which of the boot runner's ready flags are up right now. */
	ready: Record<string, boolean>;
}

function bootLogPath(): string | undefined {
	return process.env.SUPERSET_SANDBOX_BOOT_LOG;
}

/** Appends a phase to the boot log; a host without one (every non-sandbox host) records nothing. */
export function recordBootStamp(phase: BootPhase, at = Date.now()): void {
	const path = bootLogPath();
	if (!path) return;
	try {
		appendFileSync(path, `${at} ${phase}\n`);
	} catch (error) {
		console.warn("[boot-stamps] could not write (phase):", phase, error);
	}
}

/** The epoch this process started at, the way the boot script would have stamped it. */
export function processStartedAt(): number {
	return Date.now() - Math.round(process.uptime() * 1000);
}

function readStamps(path: string): BootStamp[] {
	try {
		return parseBootStamps(readFileSync(path, "utf8"));
	} catch {
		return [];
	}
}

export function readBootStamps(): BootStamp[] {
	const path = bootLogPath();
	return path ? readStamps(path) : [];
}

const BOX_LOG_CHECK_MS = 5_000;

export type BoxLogSource = "boot" | "memguard" | "desktop";

const OWN_LINE: Record<Exclude<BoxLogSource, "boot">, RegExp> = {
	memguard: /^(\d+) (memguard (?!rank ).*)$/,
	desktop: /^(\d+) (desktop .*)$/,
};

const MEMGUARD_REAP =
	/^memguard reap pid=\d+ (.+) rss=(\d+)MB .*available=(\d+)MB/;

function reapFields(line: string): Record<string, string | number> {
	const [, process, rss, available] = MEMGUARD_REAP.exec(line) ?? [];
	return process
		? {
				"memguard.process": process,
				"memguard.rss_mb": Number(rss),
				"memguard.available_mb": Number(available),
			}
		: {};
}

/** Phases whose detail names a repository, a branch or a path of the customer. */
const PRIVATE_DETAIL_PHASE = /^checkout\./;

const OWN_PHASE_FAMILIES = new Set<string>(BOOT_PHASE_FAMILIES);

function readOffsets(path: string | undefined): Record<string, number> {
	if (!path) return {};
	try {
		return JSON.parse(readFileSync(path, "utf8")) as Record<string, number>;
	} catch {
		return {};
	}
}

/**
 * Sends each new line our own scripts wrote to the box's logs, once. Each
 * boot starts these files empty. A stamp in boot.log goes as `boot.phase`. Each line keeps the time its
 * script wrote, not the time it was read;
 * the output of the steps and of every other program in these files stays on
 * the box, as do memguard's routine `rank` lines. The offsets live in the run
 * dir, which a boot clears, so a restarted host-service resumes where the
 * last one stopped.
 */
export function startSandboxBoxLogForward(args: {
	files: ReadonlyArray<{ path: string; source: BoxLogSource }>;
	offsetsPath?: string;
	every?: (tick: () => void, ms: number) => () => void;
	send?: BoxLogEmit;
}): () => void {
	const emit = args.send ?? boxLog;
	const offsets = readOffsets(args.offsetsPath);
	let bootStartedAt: number | undefined;
	let offsetsWriteFailed = false;
	const readFailed = new Set<string>();
	const send = (path: string, source: BoxLogSource, line: string) => {
		if (source !== "boot") {
			const [, at, text] = OWN_LINE[source].exec(line) ?? [];
			if (text) {
				emit(
					"info",
					text,
					{ "log.source": source, ...reapFields(text) },
					Number(at),
				);
			}
			return;
		}
		const [stamp] = parseBootStamps(line);
		if (!stamp || !OWN_PHASE_FAMILIES.has(stamp.phase.split(".")[0] ?? "")) {
			return;
		}
		bootStartedAt ??= readStamps(path)[0]?.at ?? stamp.at;
		const detail = PRIVATE_DETAIL_PHASE.test(stamp.phase)
			? ""
			: line.slice(`${stamp.at} ${stamp.phase}`.length).trim();
		emit(
			"info",
			"boot.phase",
			{
				"log.source": "boot",
				"boot.phase": stamp.phase,
				"boot.at": stamp.at,
				"boot.ms": stamp.at - bootStartedAt,
				...(detail ? { "boot.detail": detail } : {}),
			},
			stamp.at,
		);
	};
	const readNewLines = (path: string): string[] => {
		const size = statSync(path, { throwIfNoEntry: false })?.size ?? 0;
		let from = offsets[path] ?? 0;
		if (size < from) from = 0;
		if (size === from) return [];
		const chunk = Buffer.alloc(size - from);
		const fd = openSync(path, "r");
		try {
			readSync(fd, chunk, 0, chunk.length, from);
		} finally {
			closeSync(fd);
		}
		const end = chunk.lastIndexOf(0x0a);
		if (end < 0) return [];
		offsets[path] = from + end + 1;
		return chunk.subarray(0, end).toString("utf8").split("\n");
	};
	const tick = () => {
		let moved = false;
		for (const { path, source } of args.files) {
			let lines: string[];
			try {
				lines = readNewLines(path);
			} catch (error) {
				if (!readFailed.has(path)) {
					readFailed.add(path);
					console.warn("[box-logs] could not read (path):", path, error);
				}
				continue;
			}
			for (const line of lines) {
				if (line.trim()) send(path, source, line);
			}
			if (lines.length) moved = true;
		}
		if (moved && args.offsetsPath) {
			try {
				writeFileSync(args.offsetsPath, JSON.stringify(offsets));
			} catch (error) {
				if (!offsetsWriteFailed) {
					offsetsWriteFailed = true;
					console.warn("[box-logs] could not save offsets:", error);
				}
			}
		}
	};
	const every =
		args.every ??
		((run: () => void, ms: number) => {
			const timer = setInterval(run, ms);
			timer.unref?.();
			return () => clearInterval(timer);
		});
	return every(tick, BOX_LOG_CHECK_MS);
}
