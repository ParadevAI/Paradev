import { Trans, useLingui } from "@lingui/react/macro";
import { PAGE_MARGIN } from "../../constants";
import { Caption } from "../Caption";
import { Photo } from "../Photo";

export function LineCommentPhoto() {
	const { t } = useLingui();

	return (
		<section id="features" className="scroll-mt-16 pt-28 lg:pt-52">
			<figure>
				<Photo
					alt={t({
						message:
							"A comment on line 19 of pricing.ts: Use integer cents here instead of an epsilon, so this never depends on float error.",
					})}
					wide={{
						src: "/images/home/line-comment.webp",
						width: 3640,
						height: 1857,
						sizes: "100vw",
					}}
					narrow={{
						src: "/images/home/line-comment-phone.webp",
						width: 2232,
						height: 2580,
						sizes: "100vw",
					}}
					className="h-auto w-full"
				/>
				<div className={`lg:grid lg:grid-cols-12 lg:gap-x-6 ${PAGE_MARGIN}`}>
					<Caption
						title={<Trans>Comment on a line.</Trans>}
						className="mt-6 lg:col-span-6 lg:col-start-7 lg:mt-9"
					>
						<Trans>
							Select a line in the diff and write what should change. The agent
							gets your note with the file name and the line number.
						</Trans>
					</Caption>
				</div>
			</figure>
		</section>
	);
}
