import { Trans } from "@lingui/react/macro";
import Image from "next/image";
import { CLIENT_LOGOS } from "@/lib/client-logos";

export function CustomerLogos() {
	return (
		<div className="relative mt-10 lg:mt-[max(3.5rem,5.6vw)] lg:max-w-[33rem]">
			<h2 className="mb-3 text-[0.9375rem] text-muted-foreground">
				<Trans>Trusted by builders from</Trans>
			</h2>
			<ul className="grid grid-cols-3 items-center gap-x-5 sm:grid-cols-5">
				{CLIENT_LOGOS.map((client) => (
					<li key={client.name} className="flex h-10 items-center">
						<Image
							src={client.logo}
							alt={client.label}
							width={200}
							height={client.height}
							unoptimized
							className="object-contain object-left brightness-0"
							style={{
								height: client.height * 0.82,
								width: "auto",
								maxWidth: "100%",
							}}
						/>
					</li>
				))}
			</ul>
		</div>
	);
}
