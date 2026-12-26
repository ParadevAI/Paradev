import { EventEmitter } from "node:events";
import { statfsSync } from "node:fs";
import { msg } from "@lingui/core/macro";
import * as Sentry from "@sentry/electron/main";
import { i18n } from "@superset/i18n";
import { COMPANY, LINUX_INSTALL_GUIDE_URL } from "@superset/shared/constants";
import { app, dialog, autoUpdater as nativeUpdater, shell } from "electron";
import log from "electron-log/main";
import {
	AppImageUpdater,
	autoUpdater as defaultUpdater,
	type UpdateCheckResult,
} from "electron-updater";
import { env } from "main/env.main";
import { setSkipQuitConfirmation } from "main/index";
import { appState } from "main/lib/app-state";
import {
	getDebInstallStatus,
	isAptManaged,
	linuxInstall,
} from "main/lib/linux-install";
import { supersedeStagedUpdate } from "main/lib/supersede-staged-update";
import {
	isEnvironmentUpdateError,
	isUpstreamServerError,
} from "main/lib/update-error-classification";
import { redactUpdateError } from "main/lib/update-error-redaction";
import { gte, prerelease } from "semver";
import {
	AUTO_UPDATE_STATUS,
	type AutoUpdateProgress,
	type AutoUpdateStatus,
	type AutoUpdateStatusEvent,
} from "shared/auto-update";
import { PLATFORM } from "shared/constants";

// electron-updater's internal cache only self-invalidates when the remote
// sha512 differs from cached metadata, so a corrupt cached download (e.g.
// failed Squirrel install) gets retried indefinitely until the user
// manually reinstalls. Reach into the protected helper to clear it.
interface AppUpdaterInternals {
	downloadedUpdateHelper: {
		clear(): Promise<void>;
		file: string | null;
	} | null;
}

// Squirrel.Mac keeps its own staged copy. Elsewhere the installer is the cached
// file, which electron-updater deletes when a replacement download starts.
function isStagedInstallerIntact(): boolean {
	if (PLATFORM.IS_MAC) return true;
	const helper = (autoUpdater as unknown as AppUpdaterInternals)
		.downloadedUpdateHelper;
	return Boolean(helper?.file);
}

async function clearCachedUpdate(reason: string): Promise<void> {
	const helper = (autoUpdater as unknown as AppUpdaterInternals)
		.downloadedUpdateHelper;
	if (!helper) return;
	try {
		await helper.clear();
		log.info(`[auto-updater] Cleared cached update (${reason})`);
	} catch (error) {
		log.error("[auto-updater] Failed to clear cached update:", error);
	}
}

const UPDATE_CHECK_INTERVAL_MS = 1000 * 60 * 60 * 4; // 4 hours
const APT_RETRY_INTERVAL_MS = 5 * 60 * 1000;
const UPDATE_CONFIRMATION_GRACE_MS = 10_000;
const INSTALL_TIME_CHECK_TIMEOUT_MS = 2000;
// The message electron-updater attaches to the `error` event of a failed check.
const FEED_READ_ERROR_PREFIX = "Cannot check for updates";

/**
 * Detect if this is a prerelease build from app version using semver.
 * Versions like "0.0.53-canary" have prerelease component ["canary"].
 * Stable versions like "0.0.53" have no prerelease component.
 */
function isPrereleaseBuild(): boolean {
	const version = app.getVersion();
	const prereleaseComponents = prerelease(version);
	return prereleaseComponents !== null && prereleaseComponents.length > 0;
}

const IS_PRERELEASE = isPrereleaseBuild();
const IS_AUTO_UPDATE_PLATFORM = PLATFORM.IS_MAC || PLATFORM.IS_LINUX;
interface PendingAptCheck {
	request?: () => void;
	retry?: NodeJS.Timeout;
}
let pendingApt: PendingAptCheck | undefined =
	linuxInstall?.updateSource === "deb" ? {} : undefined;
let usesSystemUpdates =
	linuxInstall?.updateSource === "system" ||
	linuxInstall?.updateSource === "rpm";
// electron-builder can leave the deb marker in the shared AppImage staging tree.
const autoUpdater =
	linuxInstall?.updateSource === "appimage"
		? new AppImageUpdater()
		: defaultUpdater;

// Use explicit feed URLs to ensure we always fetch platform-specific manifests
// (for example latest-mac.yml and latest-linux.yml) from the correct release.
// - Stable: fetches from /releases/latest/download/ (latest non-prerelease)
// - Canary: fetches from /releases/download/desktop-canary/ (rolling canary tag)
const UPDATE_FEED_URL = IS_PRERELEASE
	? "https://github.com/paradevai/paradev/releases/download/desktop-canary"
	: "https://github.com/paradevai/paradev/releases/latest/download";

export type { AutoUpdateStatusEvent } from "shared/auto-update";

export const autoUpdateEmitter = new EventEmitter();

// Network errors that don't need to be shown to the user or reported: they are
// transient and the next check retries. Chromium names every transport failure
// net::ERR_* (timeouts, HTTP/2 resets, a laptop suspending mid-download, a
// proxy's certificate), and none of them is a defect in the feed or artifact —
// an enumerated list was reporting ~800 of the unlisted ones a day.
const SILENT_ERROR_PATTERNS = [
	"net::ERR_",
	"ENOTFOUND",
	"ETIMEDOUT",
	"ECONNREFUSED",
	"ECONNRESET",
];

// Certificate failures are the exception: a proxy that rewrites TLS is
// permanent, so the user needs to see why updates never arrive.
function isNetworkError(error: Error | string): boolean {
	const message = typeof error === "string" ? error : error.message;
	if (message.includes("net::ERR_CERT_")) return false;
	return SILENT_ERROR_PATTERNS.some((pattern) => message.includes(pattern));
}

// What a scheduled check lets pass in silence: the transport failed, or the
// feed host answered that it had. The interactive check keeps telling the user
// about the second, since they asked.
function isTransientError(error: Error): boolean {
	return isNetworkError(error) || isUpstreamServerError(error);
}

// Free bytes on the volume backing the updater caches, which sit beside our app
// data. Returns null when the volume can't be queried, so an unknown answer
// never reads as "out of space".
function freeStagingBytes(): number | null {
	try {
		const { bavail, bsize } = statfsSync(app.getPath("userData"));
		return bavail * bsize;
	} catch {
		return null;
	}
}

// electron-updater starts the auto-download inside checkForUpdates and hands
// back its promise unattached; every rejection has already gone through the
// `error` event, so the copy only needs to stop being unhandled.
function releaseDownloadPromise(result: UpdateCheckResult | null): void {
	result?.downloadPromise?.catch(() => {});
}

// Squirrel.Mac builds its update command disabled whenever DISABLE_UPDATE_CHECK
// is present in the process environment, and answers every check with "The
// command is disabled and cannot be executed". electron-updater only hands the
// archive to Squirrel after downloading it, so on such a machine each check
// downloads the whole release, fails, discards the cache, and repeats four
// hours later. The desktop copies the user's login-shell environment into
// process.env, so a shell export reaches Squirrel too. Honour the variable the
// way Squirrel does and skip the check.
function isUpdateCheckDisabledByEnvironment(): boolean {
	return PLATFORM.IS_MAC && process.env.DISABLE_UPDATE_CHECK !== undefined;
}

let currentStatus: AutoUpdateStatus = AUTO_UPDATE_STATUS.IDLE;
let currentVersion: string | undefined;
let currentError: string | undefined;
let currentProgress: AutoUpdateProgress | undefined;
let isDismissed = false;
let isInstalling = false;
let stagedVersion: string | undefined;
let isCheckingForNewerThanStaged = false;
let isSquirrelStaging = false;
let isInstallPendingOnSquirrel = false;

function emitStatus(
	status: AutoUpdateStatus,
	version?: string,
	error?: string,
	progress?: AutoUpdateProgress,
): void {
	currentStatus = status;
	currentVersion = version;
	currentError = error;
	currentProgress = progress;
	if (status === AUTO_UPDATE_STATUS.READY) {
		stagedVersion = version;
	} else if (
		status !== AUTO_UPDATE_STATUS.DOWNLOADING &&
		status !== AUTO_UPDATE_STATUS.CHECKING
	) {
		stagedVersion = undefined;
	}

	if (isDismissed && status === AUTO_UPDATE_STATUS.READY) {
		return;
	}

	const event: AutoUpdateStatusEvent = { status, version, error, progress };
	autoUpdateEmitter.emit("status-changed", event);
}

export function getUpdateStatus(): AutoUpdateStatusEvent {
	if (isDismissed && currentStatus === AUTO_UPDATE_STATUS.READY) {
		return { status: AUTO_UPDATE_STATUS.IDLE };
	}
	return {
		status: currentStatus,
		version: currentVersion,
		error: currentError,
		progress: currentProgress,
	};
}

export function isUpdateReadyToInstall(): boolean {
	return isInstalling || stagedVersion !== undefined;
}

export function isInstallingUpdate(): boolean {
	return isInstalling;
}

export function installUpdate(): void {
	if (env.NODE_ENV === "development") {
		// Simulate the real lifecycle so the renderer can be previewed with the
		// simulate* mutations: installing lingers, then the post-update
		// confirmation shows, then everything goes idle.
		log.info("[auto-updater] Install skipped in dev mode");
		const installedVersion = currentVersion;
		setTimeout(() => {
			emitStatus(AUTO_UPDATE_STATUS.UPDATED, installedVersion);
			setTimeout(() => emitStatus(AUTO_UPDATE_STATUS.IDLE), 6000);
		}, 3500);
		return;
	}
	// MacUpdater.quitAndInstall() registers a fresh native-updater
	// `update-downloaded` listener each time it runs before Squirrel.Mac has
	// finished staging. Without this guard, repeat clicks fan out into
	// parallel quitAndInstall calls once Squirrel fires — racing to swap
	// the binary and leaving the app on the old version.
	if (isInstalling) {
		log.info(
			"[auto-updater] Install already in progress, ignoring duplicate request",
		);
		return;
	}
	if (currentStatus !== AUTO_UPDATE_STATUS.READY) {
		log.warn(
			`[auto-updater] Install ignored: update not ready (status=${currentStatus})`,
		);
		return;
	}
	isInstalling = true;
	void installUnlessSuperseded();
}

async function installUnlessSuperseded(): Promise<void> {
	const isDownloadingNewer = await downloadNewerThanStaged({
		timeoutMs: INSTALL_TIME_CHECK_TIMEOUT_MS,
	});
	if (isDownloadingNewer) {
		isInstalling = false;
		return;
	}
	if (linuxInstall?.updateSource === "deb") {
		const status = await getDebInstallStatus(app.getVersion());
		if (status !== "ready") {
			isInstalling = false;
			if (status === "unknown") {
				log.warn(
					"[auto-updater] Could not confirm deb ownership before install",
				);
				emitStatus(AUTO_UPDATE_STATUS.ERROR);
				return;
			}
			if (status === "system") {
				autoUpdater.autoInstallOnAppQuit = false;
				usesSystemUpdates = true;
			}
			emitStatus(AUTO_UPDATE_STATUS.IDLE);
			showSystemUpdateDialog(status);
			return;
		}
	}
	setSkipQuitConfirmation();
	if (isSquirrelStaging) {
		isInstallPendingOnSquirrel = true;
		return;
	}
	autoUpdater.quitAndInstall(false, true);
}

export function dismissUpdate(): void {
	isDismissed = true;
	autoUpdateEmitter.emit("status-changed", { status: AUTO_UPDATE_STATUS.IDLE });
}

// READY comes before Squirrel.Mac finishes staging, and Squirrel refuses a
// second check until it has.
async function downloadNewerThanStaged(
	options: { isAbandoned?: () => boolean; timeoutMs?: number } = {},
): Promise<boolean> {
	if (currentStatus !== AUTO_UPDATE_STATUS.READY) return true;
	if (!stagedVersion || isCheckingForNewerThanStaged || isSquirrelStaging) {
		return false;
	}
	const replacedVersion = stagedVersion;
	return supersedeStagedUpdate({
		...options,
		stagedVersion: replacedVersion,
		fetchLatestVersion: fetchLatestVersionWithoutDownloading,
		startDownload: (version) => {
			log.info(`[auto-updater] ${version} replaces staged ${replacedVersion}`);
			isDismissed = false;
			emitStatus(AUTO_UPDATE_STATUS.DOWNLOADING, version);
			// The quit-time install on Linux deletes the running AppImage before
			// it moves the installer, and the staged installer is gone by now.
			if (!PLATFORM.IS_MAC) autoUpdater.autoInstallOnAppQuit = false;
			autoUpdater
				.downloadUpdate()
				.catch(() => {})
				.finally(() => {
					autoUpdater.autoInstallOnAppQuit = true;
				});
		},
	});
}

async function fetchLatestVersionWithoutDownloading(): Promise<string | null> {
	isCheckingForNewerThanStaged = true;
	autoUpdater.autoDownload = false;
	try {
		const result = await autoUpdater.checkForUpdates();
		return result?.isUpdateAvailable ? result.updateInfo.version : null;
	} catch (error) {
		log.info(
			`[auto-updater] Could not look for a release newer than staged ${stagedVersion}:`,
			error instanceof Error ? error.message : error,
		);
		return null;
	} finally {
		autoUpdater.autoDownload = true;
		isCheckingForNewerThanStaged = false;
	}
}

function showUpdateStagedDialog(): void {
	dialog.showMessageBox({
		type: "info",
		title: i18n._(msg({ message: "Updates" })),
		message: i18n._(
			msg({
				message: "An update is ready to install.",
			}),
		),
		detail: i18n._({
			...msg({
				message: "Version {version} installs the next time you restart.",
			}),
			values: { version: stagedVersion },
		}),
	});
}

function showLinuxUpdateLink(
	message: string,
	label: string,
	url: string,
): void {
	void dialog
		.showMessageBox({
			type: "info",
			title: i18n._(msg({ message: "Updates" })),
			message,
			buttons: [label, i18n._(msg({ message: "Close" }))],
			defaultId: 1,
			cancelId: 1,
		})
		.then(({ response }) => {
			if (response === 0) return shell.openExternal(url);
		})
		.catch((error) =>
			log.error("[auto-updater] Cannot open the Linux update link", error),
		);
}

function showSystemUpdateDialog(reason: "held" | "system" = "system"): void {
	let message: string;
	if (reason === "held") {
		message = i18n._(
			msg({
				message:
					"Your package manager has put Paradev updates on hold. Check again after the hold is lifted.",
			}),
		);
	} else if (linuxInstall?.updateSource === "rpm") {
		message = i18n._(
			msg({
				message:
					"RPM packages require manual updates unless you add the Paradev repository.",
			}),
		);
	} else {
		message = i18n._(
			msg({
				message: "Use your system package manager to update Paradev.",
			}),
		);
	}
	showLinuxUpdateLink(
		message,
		i18n._(msg({ message: "Linux installation guide" })),
		LINUX_INSTALL_GUIDE_URL,
	);
}

function handlePackageUpdateCheck(request: () => void): boolean {
	if (pendingApt) {
		pendingApt.request = request;
		if (pendingApt.retry) probeApt(pendingApt);
		return true;
	}
	if (!usesSystemUpdates) return false;
	showSystemUpdateDialog();
	return true;
}

export function checkForUpdates(): void {
	if (env.NODE_ENV === "development" || !IS_AUTO_UPDATE_PLATFORM) {
		return;
	}
	if (handlePackageUpdateCheck(checkForUpdates)) return;
	if (isUpdateCheckDisabledByEnvironment()) {
		log.info(
			"[auto-updater] Check skipped: DISABLE_UPDATE_CHECK is set in the environment",
		);
		return;
	}
	if (isInstalling) {
		log.info(`[auto-updater] Check skipped: ${stagedVersion} is installing`);
		return;
	}
	if (stagedVersion) {
		void downloadNewerThanStaged({ isAbandoned: () => isInstalling });
		return;
	}
	isDismissed = false;
	emitStatus(AUTO_UPDATE_STATUS.CHECKING);
	autoUpdater
		.checkForUpdates()
		.then(releaseDownloadPromise)
		.catch((error) => {
			if (isTransientError(error)) {
				log.info(
					"[auto-updater] Update server unreachable, will retry later:",
					error?.message,
				);
				emitStatus(AUTO_UPDATE_STATUS.IDLE);
				return;
			}
			log.error("[auto-updater] Failed to check for updates:", error);
			emitStatus(AUTO_UPDATE_STATUS.ERROR, undefined, error.message);
		});
}

export function checkForUpdatesInteractive(): void {
	if (handlePackageUpdateCheck(checkForUpdatesInteractive)) return;
	if (env.NODE_ENV === "development") {
		dialog.showMessageBox({
			type: "info",
			title: i18n._(msg({ message: "Updates" })),
			message: i18n._(
				msg({
					message: "Auto-updates are disabled in development mode.",
				}),
			),
		});
		return;
	}
	if (!IS_AUTO_UPDATE_PLATFORM) {
		dialog.showMessageBox({
			type: "info",
			title: i18n._(msg({ message: "Updates" })),
			message: i18n._(
				msg({
					message: "Auto-updates are only available on macOS and Linux.",
				}),
			),
		});
		return;
	}

	if (isUpdateCheckDisabledByEnvironment()) {
		dialog.showMessageBox({
			type: "info",
			title: i18n._(msg({ message: "Updates" })),
			message: i18n._(
				msg({
					message:
						"Auto-updates are disabled by the DISABLE_UPDATE_CHECK environment variable.",
				}),
			),
		});
		return;
	}

	if (isInstalling) {
		showUpdateStagedDialog();
		return;
	}
	if (stagedVersion) {
		void downloadNewerThanStaged({
			isAbandoned: () => isInstalling,
		}).then((isDownloading) => {
			if (!isDownloading) showUpdateStagedDialog();
		});
		return;
	}

	isDismissed = false;
	emitStatus(AUTO_UPDATE_STATUS.CHECKING);

	autoUpdater
		.checkForUpdates()
		.then((result) => {
			releaseDownloadPromise(result);
			if (
				!result?.updateInfo ||
				gte(app.getVersion(), result.updateInfo.version)
			) {
				emitStatus(AUTO_UPDATE_STATUS.IDLE);
				dialog.showMessageBox({
					type: "info",
					title: i18n._(
						msg({
							message: "No Updates",
						}),
					),
					message: i18n._(
						msg({
							message: "You're up to date!",
						}),
					),
					detail: i18n._({
						...msg({
							message: "Version {version} is the latest version.",
						}),
						values: { version: app.getVersion() },
					}),
				});
			}
		})
		.catch((error) => {
			if (isNetworkError(error)) {
				log.info("[auto-updater] Network unavailable");
				emitStatus(AUTO_UPDATE_STATUS.IDLE);
				dialog.showMessageBox({
					type: "info",
					title: i18n._(
						msg({
							message: "No Internet Connection",
						}),
					),
					message: i18n._(
						msg({
							message:
								"Unable to check for updates. Please check your internet connection.",
						}),
					),
				});
				return;
			}
			log.error("[auto-updater] Failed to check for updates:", error);
			emitStatus(AUTO_UPDATE_STATUS.ERROR, undefined, error.message);
			showUpdateCheckError();
		});
}

function showUpdateCheckError(): void {
	void dialog.showMessageBox({
		type: "error",
		title: i18n._(msg({ message: "Update Error" })),
		message: i18n._(
			msg({ message: "Failed to check for updates. Please try again later." }),
		),
	});
}

const SIMULATED_VERSION = "99.0.0-test";
let simulateDownloadInterval: NodeJS.Timeout | undefined;

function clearSimulatedDownload(): void {
	if (simulateDownloadInterval) {
		clearInterval(simulateDownloadInterval);
		simulateDownloadInterval = undefined;
	}
}

export function simulateUpdateReady(): void {
	if (env.NODE_ENV !== "development") return;
	isDismissed = false;
	clearSimulatedDownload();
	emitStatus(AUTO_UPDATE_STATUS.READY, SIMULATED_VERSION);
}

export function simulateDownloading(): void {
	if (env.NODE_ENV !== "development") return;
	isDismissed = false;
	clearSimulatedDownload();
	emitStatus(AUTO_UPDATE_STATUS.DOWNLOADING, SIMULATED_VERSION);

	// Stream fake progress so the renderer's ring/percent can be exercised,
	// then land on READY like a real download.
	const totalBytes = 48 * 1024 * 1024;
	let percent = 0;
	simulateDownloadInterval = setInterval(() => {
		percent = Math.min(percent + 3 + Math.random() * 5, 100);
		emitStatus(AUTO_UPDATE_STATUS.DOWNLOADING, SIMULATED_VERSION, undefined, {
			percent,
			transferredBytes: Math.round((percent / 100) * totalBytes),
			totalBytes,
		});
		if (percent >= 100) {
			clearSimulatedDownload();
			emitStatus(AUTO_UPDATE_STATUS.READY, SIMULATED_VERSION);
		}
	}, 300);
}

export function simulateError(): void {
	if (env.NODE_ENV !== "development") return;
	isDismissed = false;
	clearSimulatedDownload();
	emitStatus(
		AUTO_UPDATE_STATUS.ERROR,
		undefined,
		"Simulated error for testing",
	);
}

export function setupAutoUpdater(): void {
	if (env.NODE_ENV === "development" || !IS_AUTO_UPDATE_PLATFORM) {
		return;
	}
	if (pendingApt) {
		probeApt(pendingApt);
		return;
	}
	startAutoUpdater();
}

function probeApt(pending: PendingAptCheck): void {
	clearTimeout(pending.retry);
	pending.retry = undefined;
	void isAptManaged(IS_PRERELEASE)
		.then((managed) => {
			const request = pending.request;
			pending.request = undefined;
			if (managed === undefined) {
				log.warn("[auto-updater] APT check failed, will retry");
				pending.retry = setTimeout(
					() => probeApt(pending),
					APT_RETRY_INTERVAL_MS,
				).unref();
				if (request) {
					showLinuxUpdateLink(
						i18n._(
							msg({
								message:
									"Paradev couldn't check APT and will retry in five minutes. If you installed the .deb manually, you can download the latest version.",
							}),
						),
						i18n._(msg({ message: "Download from GitHub" })),
						`${COMPANY.GITHUB_URL}/releases/${IS_PRERELEASE ? "tag/desktop-canary" : "latest"}`,
					);
				}
				return;
			}
			pendingApt = undefined;
			usesSystemUpdates = managed;
			startAutoUpdater(request);
		})
		.catch((error) =>
			log.error("[auto-updater] Cannot start deb updater", error),
		);
}

function startAutoUpdater(request?: () => void): void {
	const justUpdated = reportInstalledVersion();
	if (usesSystemUpdates) {
		if (justUpdated) {
			setTimeout(() => {
				if (currentStatus === AUTO_UPDATE_STATUS.UPDATED)
					emitStatus(AUTO_UPDATE_STATUS.IDLE);
			}, UPDATE_CONFIRMATION_GRACE_MS).unref();
		}
		if (request) showSystemUpdateDialog();
		return;
	}

	// Squirrel.Mac install failures happen in ShipIt out-of-process and never
	// reach the lib's `error` event, so route both the lib's internal logger
	// and our own handler narration through electron-log. Both halves of the
	// state machine end up interleaved in ~/Library/Logs/<app name>/main.log —
	// always use `log.{info,warn,error}` here, not `console.*`.
	log.transports.file.level = "info";
	autoUpdater.logger = log;

	autoUpdater.autoDownload = true;
	autoUpdater.autoInstallOnAppQuit = true;
	if (linuxInstall?.updateSource === "deb") {
		// A forced exit skips will-quit. Only allow the library's quit handler
		// to install after rechecking the package on an orderly shutdown.
		let approved = false;
		app.once("will-quit", (event) => {
			if (!stagedVersion || isInstalling || !autoUpdater.autoInstallOnAppQuit)
				return;
			event.preventDefault();
			void getDebInstallStatus(app.getVersion()).then((status) => {
				approved = status === "ready";
				app.quit();
			});
		});
		app.once("quit", () => {
			autoUpdater.autoInstallOnAppQuit &&= approved;
		});
	}
	autoUpdater.disableDifferentialDownload = true;

	// Allow downgrade for prerelease builds so users can switch back to stable
	autoUpdater.allowDowngrade = IS_PRERELEASE;

	// Use generic provider with explicit feed URL so electron-updater can request
	// the correct manifest for the current platform from GitHub release assets.
	autoUpdater.setFeedURL({
		provider: "generic",
		url: UPDATE_FEED_URL,
	});

	log.info(
		`[auto-updater] Initialized: version=${app.getVersion()}, channel=${IS_PRERELEASE ? "canary" : "stable"}, feedURL=${UPDATE_FEED_URL}`,
	);

	autoUpdater.on("error", (error, message?: string) => {
		if (
			isCheckingForNewerThanStaged &&
			message?.startsWith(FEED_READ_ERROR_PREFIX)
		) {
			return;
		}
		// Allow retry if Squirrel surfaces an error instead of actually quitting.
		isInstalling = false;
		isInstallPendingOnSquirrel = false;
		isSquirrelStaging = false;
		const isReplacingStaged =
			currentStatus === AUTO_UPDATE_STATUS.DOWNLOADING &&
			stagedVersion !== undefined;
		const survivingVersion =
			isReplacingStaged && isStagedInstallerIntact()
				? stagedVersion
				: undefined;
		if (isTransientError(error)) {
			log.info(
				"[auto-updater] Update server unreachable, will retry later:",
				error?.message,
			);
			if (survivingVersion) {
				emitStatus(AUTO_UPDATE_STATUS.READY, survivingVersion);
			} else {
				emitStatus(AUTO_UPDATE_STATUS.IDLE);
			}
			return;
		}
		log.error(
			`[auto-updater] Error during update (currentVersion=${app.getVersion()}):`,
			error?.message || error,
		);
		if (survivingVersion) {
			emitStatus(AUTO_UPDATE_STATUS.READY, survivingVersion);
		} else {
			void clearCachedUpdate(`error: ${error?.message ?? "unknown"}`);
			emitStatus(AUTO_UPDATE_STATUS.ERROR, undefined, error.message);
		}
		const freeBytes = freeStagingBytes();
		if (!isEnvironmentUpdateError(error?.message ?? String(error), freeBytes)) {
			// Squirrel unpacks the archive beside itself under the same volume, so
			// how much room it had is the one fact that separates a release defect
			// from a machine that could never have held the staged copy. The
			// classifier reads it and then throws it away; report it too, or every
			// staging failure arrives undecidable.
			Sentry.captureException(redactUpdateError(error), {
				contexts: { update_staging: { free_bytes: freeBytes } },
			});
		}
	});

	autoUpdater.on("checking-for-update", () => {
		log.info(
			`[auto-updater] Checking for updates... (currentVersion=${app.getVersion()}, feedURL=${UPDATE_FEED_URL})`,
		);
		if (isCheckingForNewerThanStaged) return;
		emitStatus(AUTO_UPDATE_STATUS.CHECKING);
	});

	autoUpdater.on("update-available", (info) => {
		log.info(
			`[auto-updater] Update available: ${app.getVersion()} → ${info.version} (files: ${info.files?.map((f: { url: string }) => f.url).join(", ")})`,
		);
		if (isCheckingForNewerThanStaged) return;
		emitStatus(AUTO_UPDATE_STATUS.DOWNLOADING, info.version);
	});

	autoUpdater.on("update-not-available", (info) => {
		log.info(
			`[auto-updater] No updates available (currentVersion=${app.getVersion()}, latestVersion=${info.version})`,
		);
		if (isCheckingForNewerThanStaged) return;
		emitStatus(AUTO_UPDATE_STATUS.IDLE);
	});

	// Throttle renderer notifications; electron-updater emits per chunk.
	const PROGRESS_EMIT_INTERVAL_MS = 500;
	let lastProgressEmitAt = 0;
	autoUpdater.on("download-progress", (progress) => {
		log.info(
			`[auto-updater] Download progress: ${progress.percent.toFixed(1)}% (${(progress.transferred / 1024 / 1024).toFixed(1)}MB / ${(progress.total / 1024 / 1024).toFixed(1)}MB)`,
		);
		const now = Date.now();
		if (now - lastProgressEmitAt < PROGRESS_EMIT_INTERVAL_MS) return;
		lastProgressEmitAt = now;
		emitStatus(AUTO_UPDATE_STATUS.DOWNLOADING, currentVersion, undefined, {
			percent: progress.percent,
			transferredBytes: progress.transferred,
			totalBytes: progress.total,
		});
	});

	autoUpdater.on("update-downloaded", (info) => {
		log.info(
			`[auto-updater] Update downloaded: ${app.getVersion()} → ${info.version}. Ready to install.`,
		);
		isSquirrelStaging = PLATFORM.IS_MAC;
		emitStatus(AUTO_UPDATE_STATUS.READY, info.version);
	});

	if (PLATFORM.IS_MAC) {
		nativeUpdater.on("update-downloaded", () => {
			isSquirrelStaging = false;
			if (!isInstallPendingOnSquirrel) return;
			isInstallPendingOnSquirrel = false;
			autoUpdater.quitAndInstall(false, true);
		});
	}

	const interval = setInterval(() => {
		if (!usesSystemUpdates) checkForUpdates();
	}, UPDATE_CHECK_INTERVAL_MS);
	interval.unref();
	if (request) {
		request();
		return;
	}

	// Delay the first check when just updated so the confirmation isn't
	// immediately overwritten by CHECKING before the renderer sees it.
	const firstCheckDelayMs = justUpdated ? UPDATE_CONFIRMATION_GRACE_MS : 0;
	const startChecks = () => {
		setTimeout(checkForUpdates, firstCheckDelayMs);
	};
	if (app.isReady()) {
		startChecks();
	} else {
		app
			.whenReady()
			.then(startChecks)
			.catch((error) => {
				log.error("[auto-updater] Failed to start update checks:", error);
			});
	}
}

function reportInstalledVersion(): boolean {
	const lastRunVersion = appState.data.lastRunVersion;
	const currentAppVersion = app.getVersion();
	const justUpdated = !!lastRunVersion && lastRunVersion !== currentAppVersion;
	if (justUpdated) {
		log.info(
			`[auto-updater] Updated: ${lastRunVersion} → ${currentAppVersion}`,
		);
		emitStatus(AUTO_UPDATE_STATUS.UPDATED, currentAppVersion);
	}
	if (lastRunVersion !== currentAppVersion) {
		appState.data.lastRunVersion = currentAppVersion;
		appState.write().catch((error) => {
			log.error("[auto-updater] Failed to persist lastRunVersion:", error);
		});
	}
	return justUpdated;
}
