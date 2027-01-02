import { Trans } from "@lingui/react/macro";
import { LuChevronLeft, LuCopy, LuSquareTerminal } from "react-icons/lu";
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
			className="flex justify-center overflow-hidden pt-1 max-lg:-mb-10 lg:-mb-20 lg:h-[calc(100%+5rem)]"
		>
			<PhoneFrame className="-mb-12 aspect-auto! shrink-0">
				<div className="flex flex-1 flex-col gap-4 px-4 pt-3 pb-18 text-[12px] leading-[1.45]">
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
					<div className="flex flex-col gap-3 rounded-xl border border-white/10 bg-[#1C1C1C] p-3">
						<p className="flex items-start gap-2 rounded-lg bg-black/40 px-2.5 py-2 text-white/60 [&>svg]:size-3.5 [&>svg]:shrink-0">
							<LuSquareTerminal />
							<code className={`min-w-0 flex-1 ${CODE_CLASS}`}>
								git push -u origin settings-modal
							</code>
							<LuCopy />
						</p>
						<div className="flex flex-wrap justify-end gap-2 font-medium [&>span]:rounded-md [&>span]:px-2.5 [&>span]:py-1.5">
							<span className="bg-white/10">
								<Trans>Deny</Trans>
							</span>
							<span className="bg-white/10">
								<Trans>Allow for session</Trans>
							</span>
							<span className="bg-white text-black">
								<Trans>Run once</Trans>
							</span>
						</div>
					</div>
				</div>
			</PhoneFrame>
		</div>
	);
}
