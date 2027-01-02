import { Trans, useLingui } from "@lingui/react/macro";
import { LuCopy, LuPencil, LuSquareTerminal } from "react-icons/lu";
import { MockButton } from "@/app/[lang]/components/MockButton";
import type { Task } from "../../constants";

const CODE_CLASS =
	"min-w-0 font-mono text-foreground/90 text-xs [overflow-wrap:anywhere]";

interface TaskChatProps {
	task: Task;
}

export function TaskChat({ task }: TaskChatProps) {
	const { t } = useLingui();

	return (
		<div className="flex flex-col gap-5 p-5 sm:p-7">
			<p className="ml-auto max-w-[26rem] rounded-xl bg-foreground/[0.07] px-4 py-3 text-foreground">
				{t(task.prompt)}
			</p>
			{task.reply && <p className="text-foreground">{t(task.reply)}</p>}
			<div className="flex flex-col gap-3 text-muted-foreground [&_svg]:size-4 [&_svg]:shrink-0">
				<p className="flex items-center gap-2.5">
					<LuPencil aria-hidden="true" />
					<code className={CODE_CLASS}>{task.path}</code>
				</p>
				<p className="flex items-center gap-2.5">
					<LuSquareTerminal aria-hidden="true" />
					<code className={CODE_CLASS}>{task.command}</code>
				</p>
			</div>
			{task.approval && (
				<fieldset
					aria-label={t({ message: "Run this command?" })}
					className="flex flex-col gap-2.5 rounded-xl border border-warning/30 bg-warning/[0.04] px-3 py-2.5"
				>
					<p className="flex items-start gap-2 text-muted-foreground [&>svg]:mt-1 [&>svg]:size-4 [&>svg]:shrink-0">
						<LuSquareTerminal aria-hidden="true" />
						<code className="min-w-0 flex-1 font-mono text-[13px] text-foreground leading-6 [overflow-wrap:anywhere]">
							{task.approval}
						</code>
						<LuCopy aria-hidden="true" />
					</p>
					<div aria-hidden="true" className="flex flex-wrap justify-end gap-2">
						<MockButton variant="ghost">
							<Trans>Deny</Trans>
						</MockButton>
						<MockButton variant="outline">
							<Trans>Allow for session</Trans>
						</MockButton>
						<MockButton>
							<Trans>Run once</Trans>
						</MockButton>
					</div>
				</fieldset>
			)}
		</div>
	);
}
