import { env } from "@/lib/env";

/** Names the organization: the browser's session can be on another one. */
export function githubAppInstallUrl(organizationId: string): string {
	const url = new URL("/api/github/install", env.EXPO_PUBLIC_API_URL);
	url.searchParams.set("organizationId", organizationId);
	return url.toString();
}

/** The GitHub page where the App's repository access is chosen for one installation. */
export function githubAppSettingsUrl(installation: {
	installationId: string;
	accountLogin: string;
	accountType: string;
}): string {
	return installation.accountType === "Organization"
		? `https://github.com/organizations/${installation.accountLogin}/settings/installations/${installation.installationId}`
		: `https://github.com/settings/installations/${installation.installationId}`;
}
