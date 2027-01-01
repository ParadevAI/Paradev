import { env } from "@/lib/env";

/** Names the organization: the browser's session can be on another one. */
export function githubAppInstallUrl(organizationId: string): string {
	const url = new URL("/api/github/install", env.EXPO_PUBLIC_API_URL);
	url.searchParams.set("organizationId", organizationId);
	return url.toString();
}
