import { Trans, useLingui } from "@lingui/react/macro";
import Image from "next/image";
import { PAGE_MARGIN } from "../../constants";
import { Caption } from "../Caption";

export function WindowPhoto() {
	const { t } = useLingui();

	return (
		<section
			id="how-it-works"
			className={`scroll-mt-16 pt-28 lg:pt-52 ${PAGE_MARGIN}`}
		>
			<figure>
				<div className="photo-pull-back overflow-hidden">
					<Image
						src="/images/home/window.webp"
						alt={t({
							message:
								"The Paradev window with the task list, a chat with Claude Code, and the changes in pricing.ts.",
						})}
						width={3840}
						height={2400}
						sizes="calc(100vw - 3rem)"
						className="h-auto w-full"
					/>
				</div>
				<Caption
					title={<Trans>One Git worktree per task.</Trans>}
					className="mt-6 lg:mt-9"
				>
					<Trans>
						Each task on the left has its own branch and its own copy of the
						files, so agents don't overwrite each other's work. The chat is in
						the middle, and the changes are on the right.
					</Trans>
				</Caption>
			</figure>
		</section>
	);
}
