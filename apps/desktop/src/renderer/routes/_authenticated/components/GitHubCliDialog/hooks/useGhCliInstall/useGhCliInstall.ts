import { electronTrpc } from "renderer/lib/electron-trpc";

const GH_CLI_HOME_URL = "https://cli.github.com/";
const isMac = navigator.platform.toUpperCase().includes("MAC");

export type GhInstallRoute = "dialog" | "website" | "pending";

export function ghInstallRoute({
	isMac,
	brew,
}: {
	isMac: boolean;
	brew: { pending: boolean; installed: boolean | undefined };
}): GhInstallRoute {
	if (isMac || brew.installed === true) return "dialog";
	return brew.pending ? "pending" : "website";
}

/**
 * Opens the install dialog where the app can install gh: on macOS, or with
 * Homebrew elsewhere. Otherwise opens GitHub CLI's website. `pending` is true
 * while Homebrew detection runs; callers disable the action until then.
 */
export function useGhCliInstall(
	openInstallDialog: () => void,
	{ enabled = true }: { enabled?: boolean } = {},
): { install: () => void; pending: boolean } {
	const brew = electronTrpc.system.detectBrew.useQuery(undefined, {
		enabled: enabled && !isMac,
	});
	const route = ghInstallRoute({
		isMac,
		brew: { pending: brew.isPending, installed: brew.data?.installed },
	});
	return {
		pending: enabled && route === "pending",
		install: () => {
			if (route === "dialog") openInstallDialog();
			else if (route === "website") {
				window.open(GH_CLI_HOME_URL, "_blank", "noopener,noreferrer");
			}
		},
	};
}
