import { Trans } from "@lingui/react/macro";
import Image from "next/image";
import { CLIENT_LOGOS } from "@/lib/client-logos";

const LOGO_SCALE = 0.8;

export function TrustedStrip() {
	return (
		<ul className="grid grid-cols-3 gap-px overflow-hidden border-(color:--tty-line) border-t bg-(color:--tty-line) sm:grid-cols-4 lg:grid-cols-8">
			<li className="flex h-12 items-center bg-background pr-2 pl-4 text-[0.6875rem] text-muted-foreground leading-[0.875rem] sm:col-span-2 sm:text-xs sm:leading-4 sm:h-14 sm:pl-6 lg:h-16">
				<Trans>Trusted by builders from</Trans>
			</li>
			{CLIENT_LOGOS.map((client) => (
				<li
					key={client.name}
					className="flex h-12 items-center justify-center bg-background px-3 sm:h-14 lg:h-16"
				>
					<Image
						src={client.logo}
						alt={client.label}
						width={160}
						height={Math.round(client.height * LOGO_SCALE)}
						className={`max-w-full object-contain opacity-80 ${client.invert === false ? "" : "brightness-0 grayscale invert"}`}
						style={{
							height: client.height * LOGO_SCALE,
							width: "auto",
							marginTop: client.marginTop ?? 0,
						}}
						unoptimized
					/>
				</li>
			))}
		</ul>
	);
}
