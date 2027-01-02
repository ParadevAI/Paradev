import { Trans } from "@lingui/react/macro";
import { LuChevronLeft, LuSquareTerminal } from "react-icons/lu";
import { AgentLogo } from "@/app/[lang]/components/AgentLogo";
import { PhoneFrame } from "@/app/[lang]/components/PhoneShowcase/components/PhoneFrame";

const STEP_CLASS =
	"flex items-center gap-2 text-white/60 [&>svg]:size-3.5 [&>svg]:shrink-0";
const CODE_CLASS = "font-mono text-[10px] text-white/90";

export function PhoneApproval() {
	"use no memo";

	return (
		<div
			aria-hidden="true"
			className="flex h-[30rem] items-start justify-center overflow-hidden pt-1 max-lg:-mb-10 lg:-mb-20"
		>
			<PhoneFrame className="shrink-0">
				<div className="flex flex-1 flex-col gap-4 px-4 pt-3 text-[12px] leading-[1.45]">
					<div className="flex items-center gap-2.5">
						<span className="flex size-7 items-center justify-center rounded-full bg-white/10">
							<LuChevronLeft className="size-4" />
						</span>
						<span className="font-medium">Settings → modal</span>
						<span className="ml-auto">
							<AgentLogo agent="claude" />
						</span>
					</div>
					<p className="ml-6 rounded-2xl bg-white/10 px-3 py-2">
						<Trans>
							Move Settings into a modal so people don't leave their workspace.
							Keep the search filtering, and make ⌘, open it from anywhere.
						</Trans>
					</p>
					<p className={STEP_CLASS}>
						<LuSquareTerminal />
						<span>
							<Trans>
								Ran <code className={CODE_CLASS}>bun test settings</code> · 15
								passed
							</Trans>
						</span>
					</p>
					<div className="rounded-xl border border-white/10 bg-[#1C1C1C] p-3">
						<p className="flex items-center gap-2 font-medium">
							<LuSquareTerminal className="size-3.5 shrink-0 text-white/60" />
							<Trans>Run this command?</Trans>
						</p>
						<p className="mt-2.5 rounded-lg bg-black/40 px-2.5 py-2 font-mono text-[10px] text-white/90">
							git push -u origin settings-modal
						</p>
						<div className="mt-2.5 grid gap-1.5 text-center font-medium">
							<span className="rounded-lg bg-white py-1.5 text-black">
								<Trans>Run once</Trans>
							</span>
							<span className="rounded-lg bg-white/10 py-1.5">
								<Trans>Allow for session</Trans>
							</span>
							<span className="rounded-lg bg-white/10 py-1.5">
								<Trans>Deny</Trans>
							</span>
						</div>
					</div>
				</div>
			</PhoneFrame>
		</div>
	);
}
