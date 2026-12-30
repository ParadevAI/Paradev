import { Trans } from "@lingui/react/macro";
import Image from "next/image";
import { CLIENT_LOGOS } from "@/lib/client-logos";

const SHOWN = new Set([
	"wix",
	"mistral",
	"toss",
	"microsoft",
	"monday",
	"datadog",
	"bytedance",
	"grab",
	"ramp",
	"adobe",
	"nvidia",
]);

export function CustomerLogos() {
	return (
		<div>
			<h2 className="mb-5 text-sm text-muted-foreground">
				<Trans>Trusted by builders from</Trans>
			</h2>
			<ul className="flex flex-wrap items-center gap-x-8 gap-y-3 xl:flex-nowrap xl:justify-between xl:gap-x-4">
				{CLIENT_LOGOS.filter((client) => SHOWN.has(client.name)).map(
					(client) => (
						<li key={client.name} className="flex h-11 items-center">
							<Image
								src={client.logo}
								alt={client.label}
								width={200}
								height={client.height}
								unoptimized
								className="object-contain opacity-90 brightness-0"
								style={{ height: client.height, width: "auto" }}
							/>
						</li>
					),
				)}
			</ul>
		</div>
	);
}
