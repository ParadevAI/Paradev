"use client";

import { COMPANY } from "@superset/shared/constants";
import { track } from "@/lib/analytics";

const STORES = [
	{ id: "app_store", name: "App Store", href: COMPANY.APP_STORE_URL },
	{ id: "google_play", name: "Google Play", href: COMPANY.PLAY_STORE_URL },
];

export function StoreLinks() {
	return (
		<span className="mt-2 flex gap-6 text-sm">
			{STORES.map(({ id, name, href }) => (
				<a
					key={id}
					href={href}
					target="_blank"
					rel="noopener noreferrer"
					onClick={() =>
						track("mobile_store_clicked", { store: id, source: "home_places" })
					}
					className="text-foreground underline decoration-border underline-offset-4 transition-colors hover:decoration-foreground"
				>
					{name}
				</a>
			))}
		</span>
	);
}
