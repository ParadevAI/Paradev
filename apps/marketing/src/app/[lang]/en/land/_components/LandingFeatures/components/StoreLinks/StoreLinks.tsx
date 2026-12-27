"use client";

import { COMPANY } from "@superset/shared/constants";
import { FaApple, FaGooglePlay } from "react-icons/fa";
import { track } from "@/lib/analytics";

const STORES = [
	{
		store: "app_store",
		label: "App Store",
		href: COMPANY.APP_STORE_URL,
		Icon: FaApple,
	},
	{
		store: "google_play",
		label: "Google Play",
		href: COMPANY.PLAY_STORE_URL,
		Icon: FaGooglePlay,
	},
] as const;

export function StoreLinks() {
	return (
		<div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
			{STORES.map(({ store, label, href, Icon }) => (
				<a
					key={store}
					href={href}
					target="_blank"
					rel="noopener noreferrer"
					onClick={() =>
						track("mobile_store_clicked", { store, source: "land_feature" })
					}
					className="inline-flex items-center gap-2 text-muted-foreground transition-colors hover:text-foreground"
				>
					<Icon aria-hidden="true" className="size-4" />
					{label}
				</a>
			))}
		</div>
	);
}
