import { Trans, useLingui } from "@lingui/react/macro";
import { PAGE_MARGIN } from "../../constants";
import { Caption } from "../Caption";
import { Photo } from "../Photo";

export function ReplyPhoto() {
	const { t } = useLingui();

	return (
		<section className="pt-28 lg:pt-52">
			<figure className="lg:grid lg:grid-cols-12 lg:items-start">
				<div className="ml-4 sm:ml-6 lg:order-2 lg:col-span-7 lg:col-start-6 lg:ml-0">
					<Photo
						alt={t({
							message:
								"Claude Code answers that the epsilon is gone and all 7 tests pass, including a new one for fractional percentages.",
						})}
						wide={{
							src: "/images/home/reply.webp",
							width: 3336,
							height: 2770,
							sizes: "(min-width: 64rem) 58vw, 100vw",
						}}
						narrow={{
							src: "/images/home/reply-phone.webp",
							width: 2220,
							height: 3812,
							sizes: "100vw",
						}}
						className="h-auto w-full"
					/>
				</div>
				<Caption
					title={<Trans>Eleven seconds later.</Trans>}
					className={`mt-6 lg:sticky lg:top-28 lg:col-span-5 lg:mt-0 lg:pr-12 ${PAGE_MARGIN}`}
				>
					<Trans>
						Claude Code got the note, rewrote the rounding in whole numbers, and
						added a test.
					</Trans>
				</Caption>
			</figure>
		</section>
	);
}
