import { electronTrpc } from "renderer/lib/electron-trpc";

const GH_CLI_HOME_URL = "https://cli.github.com/";
const isMac = navigator.platform.toUpperCase().includes("MAC");

/**
 * Opens the install dialog where the app can install gh: on macOS, or with
 * Homebrew elsewhere. Otherwise opens GitHub CLI's website.
 */
export function useGhCliInstall(
	openInstallDialog: () => void,
	{ enabled = true }: { enabled?: boolean } = {},
): () => void {
	const brew = electronTrpc.system.detectBrew.useQuery(undefined, {
		enabled: enabled && !isMac,
	});
	return () => {
		if (isMac || brew.data?.installed === true) {
			openInstallDialog();
			return;
		}
		window.open(GH_CLI_HOME_URL, "_blank", "noopener,noreferrer");
	};
}
