import { execFile } from "node:child_process";

type RunCommand = (file: string, args: string[]) => Promise<string>;

const COMMAND_TIMEOUT_MS = 1000;

const runCommand: RunCommand = (file, args) =>
	new Promise((resolve, reject) => {
		execFile(file, args, { timeout: COMMAND_TIMEOUT_MS }, (error, stdout) =>
			error ? reject(error) : resolve(stdout),
		);
	});

/**
 * The notification spec has no query for Do Not Disturb. GNOME keeps it in a
 * setting; KDE Plasma has an `Inhibited` property on the notification service.
 * A desktop with neither reads as off.
 */
export async function isLinuxDoNotDisturbOn(
	currentDesktop = process.env.XDG_CURRENT_DESKTOP ?? "",
	run: RunCommand = runCommand,
): Promise<boolean> {
	try {
		if (currentDesktop.toUpperCase().split(":").includes("GNOME")) {
			const showBanners = await run("gsettings", [
				"get",
				"org.gnome.desktop.notifications",
				"show-banners",
			]);
			return showBanners.trim() === "false";
		}
		const inhibited = await run("gdbus", [
			"call",
			"--session",
			"--dest",
			"org.freedesktop.Notifications",
			"--object-path",
			"/org/freedesktop/Notifications",
			"--method",
			"org.freedesktop.DBus.Properties.Get",
			"org.freedesktop.Notifications",
			"Inhibited",
		]);
		return inhibited.includes("<true>");
	} catch {
		return false;
	}
}
