import { Trans } from "@lingui/react/macro";
import { COMPANY } from "@superset/shared/constants";
import { cn } from "@superset/ui/utils";
import { FaApple, FaGooglePlay } from "react-icons/fa";
import { TrackedLink } from "../../../../../TrackedLink";
import { Pane } from "../../../Pane";

const STORES = [
	{
		id: "app_store",
		href: COMPANY.APP_STORE_URL,
		name: "App Store",
		Icon: FaApple,
	},
	{
		id: "google_play",
		href: COMPANY.PLAY_STORE_URL,
		name: "Google Play",
		Icon: FaGooglePlay,
	},
];

interface PhonePaneProps {
	className?: string;
}

export function PhonePane({ className }: PhonePaneProps) {
	return (
		<Pane
			title="iOS, Android"
			className={cn("px-4 pt-7 pb-6 sm:px-6 lg:pt-9 lg:pb-8", className)}
		>
			<span id="mobile" className="absolute top-0 scroll-mt-24" />
			<h3 className="font-medium text-base text-foreground">
				<Trans>Your phone</Trans>
			</h3>
			<p className="mt-1.5 max-w-[60ch] text-pretty text-muted-foreground text-sm leading-6">
				<Trans>
					Start agents, answer them and review their changes from an iPhone,
					iPad or Android phone. Needs Paradev Pro.
				</Trans>
			</p>
			<ul className="mt-4 flex flex-wrap gap-3">
				{STORES.map(({ id, href, name, Icon }) => (
					<li key={id}>
						<TrackedLink
							href={href}
							event="mobile_store_clicked"
							properties={{ store: id, source: "home_hosts" }}
							target="_blank"
							rel="noopener noreferrer"
							className="flex h-11 items-center gap-2 border border-(color:--tty-line) px-4 text-foreground text-sm transition-colors hover:border-foreground focus-visible:outline-2 focus-visible:outline-brand focus-visible:outline-offset-2"
						>
							<Icon aria-hidden="true" className="size-4" />
							{name}
						</TrackedLink>
					</li>
				))}
			</ul>
		</Pane>
	);
}
