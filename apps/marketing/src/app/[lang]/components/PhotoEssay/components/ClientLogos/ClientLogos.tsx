import { Trans } from "@lingui/react/macro";
import Image from "next/image";
import { CLIENT_LOGOS } from "@/lib/client-logos";
import { BODY_TYPE, PAGE_MARGIN } from "../../constants";

export function ClientLogos() {
	return (
		<section className={`pt-28 lg:pt-48 ${PAGE_MARGIN}`}>
			<h2 className={`font-semibold text-foreground ${BODY_TYPE}`}>
				<Trans>Trusted by builders from</Trans>
			</h2>
			<ul className="mt-6 grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-4 lg:mt-9 lg:grid-cols-7 lg:gap-y-9">
				{CLIENT_LOGOS.map((client) => (
					<li key={client.name} className="flex h-12 items-center">
						<Image
							src={client.logo}
							alt={client.label}
							width={200}
							height={client.height}
							unoptimized
							className={`w-auto grayscale ${client.invert === false ? "invert" : "brightness-0"}`}
							style={{ height: client.height, marginTop: client.marginTop }}
						/>
					</li>
				))}
			</ul>
		</section>
	);
}
