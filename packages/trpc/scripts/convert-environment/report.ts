export interface MoveResult {
	foldersSeconds: number;
	foldersBytes: number;
	diffSeconds: number;
	upperSeconds: number;
	upperBytes: number;
	totalSeconds: number;
	driveUsed: number;
	upperPaths: number;
	whiteouts: number;
	conflicts: string[];
	frozen: number;
	bundleOwned: number;
}

export interface CheckResult {
	name: string;
	pass: boolean;
	detail: string;
}

function field(text: string, pattern: RegExp): number {
	const match = pattern.exec(text);
	if (!match?.[1]) throw new Error(`move output has no ${pattern.source}`);
	return Number(match[1]);
}

/** Reads what move.sh printed and the report rootdiff.py wrote. */
export function parseMove(log: string, report: string): MoveResult {
	return {
		foldersSeconds: field(log, /^STEP folders ([\d.]+)/m),
		foldersBytes: field(log, /^STEP folders [\d.]+ bytes=(\d+)/m),
		diffSeconds: field(log, /^STEP diff ([\d.]+)/m),
		upperSeconds: field(log, /^STEP upper ([\d.]+)/m),
		upperBytes: field(log, /^STEP upper [\d.]+ bytes=(\d+)/m),
		totalSeconds: field(log, /^MOVED total=([\d.]+)/m),
		driveUsed: field(log, /^MOVED .*drive_used=(\d+)/m),
		upperPaths: field(report, /^RESULT .*\bupper=(\d+)/m),
		whiteouts: field(report, /^RESULT .*\bwhiteouts=(\d+)/m),
		frozen: field(report, /^RESULT .*\bfrozen=(\d+)/m),
		bundleOwned: field(report, /^RESULT .*\bowned=(\d+)/m),
		conflicts: [...report.matchAll(/^CONFLICT (.+)$/gm)].map(
			(match) => match[1] ?? "",
		),
	};
}

/** `CHECK <name> PASS|FAIL <detail>` lines, in order. */
export function parseChecks(output: string): CheckResult[] {
	return [...output.matchAll(/^CHECK (\S+) (PASS|FAIL) ?(.*)$/gm)].map(
		(match) => ({
			name: match[1] ?? "",
			pass: match[2] === "PASS",
			detail: (match[3] ?? "").trim(),
		}),
	);
}

/** File count and bytes of regular files, as `tree <count> <bytes>`. */
export function parseTree(output: string): { count: number; bytes: number } {
	const match = /^tree (\d+) (\d+)$/m.exec(output);
	if (!match?.[1] || !match[2]) throw new Error(`no tree in: ${output}`);
	return { count: Number(match[1]), bytes: Number(match[2]) };
}

export function gigabytes(bytes: number): string {
	return `${(bytes / 1e9).toFixed(2)} GB`;
}
