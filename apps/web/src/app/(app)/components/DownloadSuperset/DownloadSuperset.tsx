import { msg } from "@lingui/core/macro";
import { COMPANY, DOWNLOAD_URL_MAC_ARM64 } from "@superset/shared/constants";
import { Button } from "@superset/ui/button";
import { Download, Globe } from "lucide-react";
import { headers } from "next/headers";
import { FaGithub } from "react-icons/fa";
import { initServerI18n } from "@/lib/i18n-server";
import { ProductDemo } from "./components/ProductDemo";
import { isLinuxDesktop } from "./utils/isLinuxDesktop";

export async function DownloadSuperset() {
	const i18n = await initServerI18n();
	const isLinux = isLinuxDesktop((await headers()).get("user-agent"));

	return (
		<div className="flex flex-col gap-8">
			<div className="flex flex-col items-center gap-6 text-center">
				<div>
					<h1 className="mb-3 text-3xl font-medium">
						{i18n._(
							msg({
								message: "Download Paradev",
							}),
						)}
					</h1>
					<p className="text-muted-foreground">
						{i18n._(
							msg({
								message:
									"Use the desktop app to start running parallel coding agents.",
							}),
						)}
					</p>
				</div>

				<div className="flex flex-wrap justify-center gap-3">
					<Button size="lg" className="gap-2" asChild>
						<a
							href={
								isLinux
									? `${COMPANY.MARKETING_URL}/download`
									: DOWNLOAD_URL_MAC_ARM64
							}
						>
							{isLinux
								? i18n._(msg({ message: "Download for Linux" }))
								: i18n._(msg({ message: "Download for Mac" }))}
							<Download className="size-5" />
						</a>
					</Button>
					{process.env.AGENTS_ENABLED ? (
						<Button variant="outline" size="lg" className="gap-2" asChild>
							<a href="/agents">
								{i18n._(
									msg({
										message: "Open in browser",
									}),
								)}
								<Globe className="size-5" />
							</a>
						</Button>
					) : null}
					<Button variant="outline" size="lg" className="gap-2" asChild>
						<a
							href={COMPANY.GITHUB_URL}
							target="_blank"
							rel="noopener noreferrer"
						>
							{i18n._(
								msg({
									message: "Star on GitHub",
								}),
							)}
							<FaGithub className="size-5" />
						</a>
					</Button>
				</div>
			</div>

			<ProductDemo />
		</div>
	);
}
