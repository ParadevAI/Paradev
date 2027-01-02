import { Trans } from "@lingui/react/macro";
import { SectionIntro } from "@/app/[lang]/components/SectionIntro";
import type { TrackSegment } from "@/app/[lang]/components/StateTrack";
import { LineComment } from "./components/LineComment";
import { PhoneApproval } from "./components/PhoneApproval";
import { PullRequestCard } from "./components/PullRequestCard";
import { StoryStep } from "./components/StoryStep";
import { WorktreeList } from "./components/WorktreeList";

const WORKING: TrackSegment[] = [["working", 34]];
const ATTENTION: TrackSegment[] = [...WORKING, ["attention", 8]];
const FINISHED: TrackSegment[] = [
	...ATTENTION,
	["working", 16],
	["finished", 5],
];
const MERGED: TrackSegment[] = [...FINISHED, ["review", 14], ["merged", 6]];

export function TaskStorySection() {
	return (
		<section id="how-it-works" className="scroll-mt-24 pt-20 sm:pt-28">
			<div className="mx-auto max-w-7xl px-6 sm:px-8">
				<SectionIntro
					title={<Trans>Follow one task from prompt to merge.</Trans>}
				>
					<Trans>
						In the first workspace above, Claude Code is moving Settings into a
						modal. This is how that change gets merged.
					</Trans>
				</SectionIntro>
			</div>
			<ol className="mt-12 sm:mt-16">
				<StoryStep
					track={WORKING}
					states={["working"]}
					title={<Trans>It gets its own worktree.</Trans>}
					description={
						<Trans>
							Paradev creates a Git worktree and a branch for every task, so ten
							agents can run at once without overwriting each other's files. If
							two of them change the same lines, you resolve the conflict when
							you merge.
						</Trans>
					}
					quote="worktrees"
					hideVisualOnPhones
				>
					<WorktreeList />
				</StoryStep>
				<StoryStep
					track={ATTENTION}
					states={["attention"]}
					title={<Trans>It asks before it pushes.</Trans>}
					description={
						<Trans>
							Give an agent full access, or have it ask before it acts. When it
							needs an answer, its workspace is marked Needs attention. Answer
							in the app, or from your phone on a paid plan.
						</Trans>
					}
					quote="phone"
				>
					<PhoneApproval />
				</StoryStep>
				<StoryStep
					track={FINISHED}
					states={["finished"]}
					title={<Trans>You comment on the diff.</Trans>}
					description={
						<Trans>
							Select the lines you want changed and write a comment. The agent
							gets it with the file name and the line range.
						</Trans>
					}
				>
					<LineComment />
				</StoryStep>
				<StoryStep
					track={MERGED}
					states={["review", "merged"]}
					title={<Trans>You merge the pull request.</Trans>}
					description={
						<Trans>
							Create the GitHub pull request in the app, follow its checks and
							review comments there, and merge it. After you archive the
							workspace, Paradev deletes its worktree.
						</Trans>
					}
				>
					<PullRequestCard />
				</StoryStep>
			</ol>
		</section>
	);
}
