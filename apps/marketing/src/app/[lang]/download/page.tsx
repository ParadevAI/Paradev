import { msg } from "@lingui/core/macro";
import { getI18nInstance } from "@superset/i18n/server";
import type { Metadata } from "next";
import { localizedAlternates } from "@/app/[lang]/metadata";
import { initServerI18n } from "@/app/i18n-server";
import { DownloadInterstitial } from "./components/DownloadInterstitial";
import { ReleaseList } from "./components/ReleaseList";
import { SurfaceCards } from "./components/SurfaceCards";
import { getDesktopReleases } from "./utils/getDesktopReleases";

export async function generateMetadata(): Promise<Metadata> {
	const _lang = await initServerI18n();
	const i18n = getI18nInstance(_lang);
	return {
		title: i18n._(
			msg({
				message: "Download Paradev",
			}),
		),
		description: i18n._(
			msg({
				message:
					"Get the Paradev desktop app for macOS and Linux, the CLI, and the iOS and Android app, with installers for recent desktop releases.",
			}),
		),
		alternates: localizedAlternates(_lang, "/download"),
	};
}

export default async function DownloadPage() {
	await initServerI18n();
	const releases = await getDesktopReleases();
	const linuxArm64Url = releases[0]?.platforms
		.find((platform) => platform.os === "Linux")
		?.assets.find((asset) => asset.key === "linux-appimage-arm64")?.url;

	return (
		<main className="mx-auto w-full max-w-6xl px-6 py-12 sm:px-8 sm:py-16">
			<DownloadInterstitial linuxArm64Url={linuxArm64Url} />
			<SurfaceCards linuxArm64Url={linuxArm64Url} />
			<div className="mt-12 sm:mt-16">
				<ReleaseList releases={releases} />
			</div>
		</main>
	);
}
