import fs from "node:fs/promises";
import path from "node:path";
import {
	downloadVerified,
	type Fetcher,
	fetchOk,
	InstallError,
} from "../../../utils/download-verified";
import { type AgentInstallEvent, toFailedEvent } from "../agent-install-event";
import { isReleaseVersion } from "../release-version";

const GROK_RELEASES_URL = "https://x.ai/cli/unified";
const STAGING_PREFIX = ".grok-staging-";

interface InstallGrokOptions {
	fetch: Fetcher;
	arch: "arm64" | "x64";
	installedPath: string;
	verifySignature: (binaryPath: string) => Promise<boolean>;
	readVersion: (binaryPath: string) => Promise<string | null>;
	onProgress?: (event: AgentInstallEvent) => void;
	signal?: AbortSignal;
}

function warnCleanup(dir: string, error: NodeJS.ErrnoException) {
	if (error.code !== "ENOENT") {
		console.warn(
			"[install-grok] Staging cleanup failed",
			path.basename(dir),
			error.code,
		);
	}
}

async function removeStaging(dir: string): Promise<void> {
	try {
		await fs.rm(path.join(dir, "grok"), { force: true });
		await fs.rmdir(dir);
	} catch (error) {
		warnCleanup(dir, error as NodeJS.ErrnoException);
	}
}

export async function removeStaleGrokStaging(
	installedPath: string,
): Promise<void> {
	const binDir = path.dirname(installedPath);
	try {
		const entries = await fs.readdir(binDir, { withFileTypes: true });
		for (const entry of entries) {
			if (
				entry.isDirectory() &&
				entry.name.startsWith(STAGING_PREFIX) &&
				/^[a-zA-Z0-9]{6}$/.test(entry.name.slice(STAGING_PREFIX.length))
			) {
				await removeStaging(path.join(binDir, entry.name));
			}
		}
	} catch (error) {
		warnCleanup(binDir, error as NodeJS.ErrnoException);
	}
}

export async function installGrok(
	options: InstallGrokOptions,
): Promise<AgentInstallEvent> {
	const { fetch, installedPath, onProgress, signal } = options;
	let stagingDir: string | undefined;
	try {
		const latest = await fetchOk(fetch, `${GROK_RELEASES_URL}/latest`, {
			signal,
		});
		const version = (await latest.text()).trim();
		if (!isReleaseVersion(version)) throw new InstallError("download");

		const cpu = options.arch === "arm64" ? "aarch64" : "x86_64";
		const asset = `agent-host-${version}-macos-${cpu}`;
		const url = `${GROK_RELEASES_URL}/${asset}`;
		const manifest = await fetchOk(fetch, `${url}.sha256`, { signal });
		const [checksum, name] = (await manifest.text()).trim().split(/\s+/);
		if (
			!checksum ||
			!/^[a-f0-9]{64}$/.test(checksum) ||
			(name !== undefined && name !== asset)
		) {
			throw new InstallError("checksum");
		}

		const binDir = path.dirname(installedPath);
		await fs.mkdir(binDir, { recursive: true });
		stagingDir = await fs.mkdtemp(path.join(binDir, STAGING_PREFIX));
		const binaryPath = path.join(stagingDir, "grok");
		await downloadVerified({
			fetch,
			url,
			destPath: binaryPath,
			digest: { algorithm: "sha256", encoding: "hex", value: checksum },
			signal,
			onProgress: (receivedBytes, totalBytes) =>
				onProgress?.({ stage: "downloading", receivedBytes, totalBytes }),
		});

		onProgress?.({ stage: "verifying" });
		if (!(await options.verifySignature(binaryPath))) {
			throw new InstallError("signature");
		}
		signal?.throwIfAborted();
		await fs.chmod(binaryPath, 0o755);
		if ((await options.readVersion(binaryPath)) !== version) {
			throw new InstallError("install");
		}

		onProgress?.({ stage: "installing" });
		signal?.throwIfAborted();
		await fs.rename(binaryPath, installedPath);
		return { stage: "done", version, path: installedPath };
	} catch (error) {
		return toFailedEvent(error);
	} finally {
		if (stagingDir) await removeStaging(stagingDir);
	}
}
