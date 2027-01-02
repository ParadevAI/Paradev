import { Trans, useLingui } from "@lingui/react/macro";
import Image from "next/image";
import { PAGE_MARGIN } from "../../constants";
import { Caption } from "../Caption";

export function ApprovalPhoto() {
	const { t } = useLingui();

	return (
		<section className={`pt-32 lg:pt-72 ${PAGE_MARGIN}`}>
			<figure className="mx-auto max-w-[46rem]">
				<Image
					src="/images/home/approval.webp"
					alt={t({
						message:
							"A card that asks for approval of an rm -rf command. It warns that an empty path variable could delete the wrong folder. The buttons are Deny and Run once.",
					})}
					width={1920}
					height={924}
					sizes="(min-width: 48rem) 46rem, 100vw"
					className="h-auto w-full"
				/>
				<Caption
					title={<Trans>It still asks first.</Trans>}
					className="mt-6 lg:mt-9"
				>
					<Trans>
						Even with full access, Claude Code stops before a command like this
						one. The card says why, and you decide.
					</Trans>
				</Caption>
			</figure>
		</section>
	);
}
