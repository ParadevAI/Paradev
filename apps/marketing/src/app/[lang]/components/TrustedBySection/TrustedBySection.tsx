import { Trans } from "@lingui/react/macro";
import Image from "next/image";
import { CLIENT_LOGOS } from "@/lib/client-logos";

export function TrustedBySection() {
	return (
		<section className="mx-auto w-full max-w-7xl px-5 pt-7 sm:px-8 sm:pt-6">
			<h2 className="mb-4 text-sm text-muted-foreground">
				<Trans>Trusted by builders from</Trans>
			</h2>
			<div className="grid grid-cols-3 items-center justify-items-center gap-y-5 border-b border-border pb-8 lg:grid-cols-7">
				{CLIENT_LOGOS.slice(0, 7).map((client) => (
					<div
						key={client.name}
						className="relative w-full min-w-0 opacity-90 in-[.paper]:invert last:hidden lg:last:block"
						style={{ height: client.height, marginTop: client.marginTop }}
					>
						<Image
							src={client.logo}
							alt={client.label}
							fill
							className={`object-contain px-2 sm:scale-110 sm:px-4 ${client.invert === false ? "" : "brightness-0 invert"}`}
							style={{ borderRadius: client.borderRadius }}
							unoptimized
						/>
					</div>
				))}
			</div>
		</section>
	);
}
