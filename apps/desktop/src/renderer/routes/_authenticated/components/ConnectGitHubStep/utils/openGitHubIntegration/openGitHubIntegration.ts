import { env } from "renderer/env.renderer";

export function openGitHubIntegration() {
	window.open(`${env.NEXT_PUBLIC_WEB_URL}/integrations/github`, "_blank");
}
