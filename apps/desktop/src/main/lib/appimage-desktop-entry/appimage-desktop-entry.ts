import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import {
	access,
	link,
	lstat,
	mkdir,
	mkdtemp,
	readdir,
	readFile,
	rename,
	rm,
	stat,
	writeFile,
} from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { prerelease } from "semver";

const OWNER_KEY = "X-Paradev-AppImage-Integration";

type Identity = "stable" | "canary";

function hasControlChar(value: string): boolean {
	return [...value].some((char) => {
		const code = char.charCodeAt(0);
		return code < 0x20 || code === 0x7f;
	});
}
const FIELD_CODE = /^%[a-zA-Z]$/;

function escapeStringValue(value: string): string {
	return value.replace(/\\/g, "\\\\");
}

/** Quotes one Exec argument per the desktop entry spec, including the string-level escape applied after it. */
export function quoteExecArg(arg: string): string {
	const quoted = `"${arg.replace(/[\\"`$]/g, (char) => `\\${char}`)}"`;
	return escapeStringValue(quoted.replace(/%/g, "%%"));
}

function splitExec(value: string): string[] | null {
	if (/["'\\]/.test(value)) return null;
	return value.trim().split(/\s+/);
}

export function buildAppImageDesktopEntry({
	source,
	appImagePath,
	iconPath,
	identity,
}: {
	source: string;
	appImagePath: string;
	iconPath: string;
	identity: Identity;
}): string | null {
	const lines = source.split(/\r?\n/);
	const mainExecLine = lines.find((line) => line.startsWith("Exec="));
	const mainExec = mainExecLine && splitExec(mainExecLine.slice(5));
	if (!mainExec || mainExec.length === 0) return null;
	const launchFlags = mainExec.slice(1).filter((arg) => !FIELD_CODE.test(arg));
	// GLib checks the executable before expanding %% in the Exec line.
	const launcher = appImagePath.includes("%")
		? `/usr/bin/env ${quoteExecArg(appImagePath)}`
		: quoteExecArg(appImagePath);

	const output: string[] = [];
	let group = "";
	const closeMainGroup = () => {
		if (group !== "Desktop Entry") return;
		while (output.length > 0 && output[output.length - 1] === "") output.pop();
		output.push(
			`TryExec=${escapeStringValue(appImagePath)}`,
			`${OWNER_KEY}=${identity}`,
			"",
		);
	};

	for (const line of lines) {
		const header = /^\[(.+)\]$/.exec(line);
		if (header) {
			closeMainGroup();
			group = header[1];
			output.push(line);
			continue;
		}
		const inMain = group === "Desktop Entry";
		const inAction = group.startsWith("Desktop Action ");
		if (
			inMain &&
			(line.startsWith("TryExec=") || line.startsWith(`${OWNER_KEY}=`))
		) {
			continue;
		}
		if (inMain && line.startsWith("Icon=")) {
			output.push(`Icon=${escapeStringValue(iconPath)}`);
			continue;
		}
		if ((inMain || inAction) && line.startsWith("Exec=")) {
			const tokens = splitExec(line.slice(5));
			if (!tokens || tokens.length === 0) return null;
			const args = tokens.slice(1);
			const flags = inMain
				? []
				: launchFlags.filter((flag) => !args.includes(flag));
			output.push(`Exec=${[launcher, ...flags, ...args].join(" ")}`);
			continue;
		}
		output.push(line);
	}
	closeMainGroup();
	while (output.length > 0 && output[output.length - 1] === "") output.pop();
	return `${output.join("\n")}\n`;
}

async function exists(file: string): Promise<boolean> {
	return access(file).then(
		() => true,
		() => false,
	);
}

async function readOptional(file: string): Promise<Buffer | null> {
	return readFile(file).catch((error: NodeJS.ErrnoException) => {
		if (error.code === "ENOENT") return null;
		throw error;
	});
}

function checksum(data: string | Buffer) {
	return createHash("sha256").update(data).digest("hex");
}

function withChecksums(entry: string, icon: Buffer, previous?: Buffer) {
	const extra = previous ? ` ${checksum(previous)}` : "";
	return `# Paradev ${checksum(entry)} ${checksum(icon)}${extra}\n${entry}`;
}

function isUnmodified(
	entry: string,
	icon: Buffer | null,
	packagedIcon: Buffer,
	identity: Identity,
) {
	const [header, ...lines] = entry.split("\n");
	if (!lines.includes(`${OWNER_KEY}=${identity}`)) return false;
	const [, , entryHash, iconHash, previousHash] = header.split(" ");
	return (
		header.startsWith("# Paradev ") &&
		entryHash === checksum(lines.join("\n")) &&
		(!icon ||
			icon.equals(packagedIcon) ||
			[iconHash, previousHash].includes(checksum(icon)))
	);
}

async function isFileOrMissing(file: string) {
	return lstat(file).then(
		(stat) => stat.isFile(),
		(error: NodeJS.ErrnoException) => error.code === "ENOENT",
	);
}

export async function publishIfUnchanged(
	file: string,
	data: string | Buffer,
	expected: Buffer | null,
) {
	const parent = path.dirname(file);
	await mkdir(parent, { recursive: true });
	const staging = await mkdtemp(path.join(parent, ".paradev-"));
	const next = path.join(staging, "next");
	const saved = path.join(staging, "previous");
	let retain = false;
	try {
		await writeFile(next, data, { mode: 0o644, flag: "wx" });
		if (expected) {
			if (!(await isFileOrMissing(file))) return false;
			// Inspect the file we actually displaced. A final read before rename still races a save.
			await rename(file, saved);
			retain = true;
			if (
				!(await lstat(saved)).isFile() ||
				!(await readFile(saved)).equals(expected)
			) {
				return false;
			}
		}
		await link(next, file);
		retain = false;
		return true;
	} finally {
		if (retain) {
			await rm(next, { force: true });
			try {
				await link(saved, file);
				await rm(staging, { recursive: true });
			} catch {
				console.warn("[main] Preserved previous launcher file at", saved);
			}
		} else {
			await rm(staging, { recursive: true });
		}
	}
}

async function isManagedElsewhere(
	applicationsDir: string,
	ownFile: string,
	appImagePath: string,
): Promise<boolean> {
	const entries = await readdir(applicationsDir, { withFileTypes: true }).catch(
		() => [],
	);
	const paths = [escapeStringValue(appImagePath), quoteExecArg(appImagePath)];
	for (const file of entries) {
		const target = path.join(applicationsDir, file.name);
		if (!file.name.endsWith(".desktop") || target === ownFile) continue;
		if (
			!file.isFile() &&
			!(
				file.isSymbolicLink() &&
				(await stat(target).catch(() => null))?.isFile()
			)
		)
			continue;
		const text = await readFile(target, "utf8").catch(() => "");
		for (const line of text.split(/\r?\n/)) {
			if (line === `TryExec=${escapeStringValue(appImagePath)}`) return true;
			if (!line.startsWith("Exec=")) continue;
			const command = line
				.slice(5)
				.trim()
				.replace(/^\/usr\/bin\/env\s+/, "");
			if (paths.some((arg) => command === arg || command.startsWith(`${arg} `)))
				return true;
		}
	}
	return false;
}

function refreshDesktopDatabase(applicationsDir: string): void {
	execFile("update-desktop-database", [applicationsDir], () => {});
}

export async function ensureAppImageDesktopEntry({
	env,
	version,
	onChanged = refreshDesktopDatabase,
}: {
	env: NodeJS.ProcessEnv;
	version: string;
	onChanged?: (applicationsDir: string) => void;
}): Promise<"written" | "unchanged" | "skipped"> {
	const appImagePath = env.APPIMAGE;
	const appDir = env.APPDIR;
	if (
		!appImagePath ||
		!appDir ||
		!path.isAbsolute(appDir) ||
		!path.isAbsolute(appImagePath)
	)
		return "skipped";

	const home = env.HOME || homedir();
	const dataHome =
		env.XDG_DATA_HOME && path.isAbsolute(env.XDG_DATA_HOME)
			? env.XDG_DATA_HOME
			: path.join(home, ".local", "share");
	const optOuts = [
		path.join(dataHome, "appimagekit", "no_desktopintegration"),
		"/usr/share/appimagekit/no_desktopintegration",
	];
	for (const optOut of optOuts) {
		if (await exists(optOut)) return "skipped";
	}

	const identity: Identity = prerelease(version)?.length ? "canary" : "stable";
	const baseName =
		identity === "canary" ? "paradev-canary-appimage" : "paradev-appimage";
	const applicationsDir = path.join(dataHome, "applications");
	const entryFile = path.join(applicationsDir, `${baseName}.desktop`);
	const iconFile = path.join(dataHome, "icons", `${baseName}.png`);
	if (hasControlChar(appImagePath) || hasControlChar(iconFile))
		return "skipped";

	if (!(await isFileOrMissing(entryFile)) || !(await isFileOrMissing(iconFile)))
		return "skipped";
	let current = await readOptional(entryFile);
	const currentIcon = await readOptional(iconFile);
	const source = await readOptional(path.join(appDir, "superset.desktop"));
	const icon = await readOptional(path.join(appDir, ".DirIcon"));
	if (!source?.length || !icon?.length) return "skipped";
	if (
		current &&
		!isUnmodified(current.toString("utf8"), currentIcon, icon, identity)
	)
		return "skipped";
	if (!current && currentIcon && !currentIcon.equals(icon)) return "skipped";
	const entry = buildAppImageDesktopEntry({
		source: source.toString("utf8"),
		appImagePath,
		iconPath: iconFile,
		identity,
	});
	if (!entry) return "skipped";

	const content = withChecksums(entry, icon);
	const entryChanged = current?.toString("utf8") !== content;
	if (
		entryChanged &&
		(await isManagedElsewhere(applicationsDir, entryFile, appImagePath))
	)
		return "skipped";
	const iconChanged = !currentIcon?.equals(icon);
	if (!iconChanged && !entryChanged) return "unchanged";
	if (iconChanged && entryChanged) {
		// Until both writes finish, either icon belongs to this entry, even across upgrades.
		const pending = Buffer.from(
			withChecksums(entry, icon, currentIcon ?? undefined),
		);
		if (!(await publishIfUnchanged(entryFile, pending, current)))
			return "skipped";
		current = pending;
	}
	if (iconChanged && !(await publishIfUnchanged(iconFile, icon, currentIcon)))
		return "skipped";
	if (
		current?.toString("utf8") !== content &&
		!(await publishIfUnchanged(entryFile, content, current))
	)
		return "skipped";
	onChanged(applicationsDir);
	return "written";
}
