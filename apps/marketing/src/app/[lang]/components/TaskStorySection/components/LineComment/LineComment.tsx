import { Trans, useLingui } from "@lingui/react/macro";
import { AgentLogo } from "@/app/[lang]/components/AgentLogo";
import { type DiffLine, DiffLines } from "@/app/[lang]/components/DiffLines";
import { MockButton } from "@/app/[lang]/components/MockButton";

const SELECTION = { start: 18, end: 20 };

const LINES: readonly DiffLine[] = [
	{ number: 17, code: "  useEffect(function bind() {" },
	{
		number: SELECTION.start,
		change: "add",
		selected: true,
		code: "    // ⌘, opens Settings from anywhere",
	},
	{
		number: 19,
		change: "add",
		selected: true,
		code: '    hotkeys.bind("mod+comma", openSettings,',
	},
	{
		number: SELECTION.end,
		change: "add",
		selected: true,
		code: "      { global: true });",
	},
];

const LINES_AFTER: readonly DiffLine[] = [
	{ number: 21, code: "    return hotkeys.attach(scope);" },
	{ number: 22, code: "  }, [scope]);" },
];

export function LineComment() {
	"use no memo";
	const { t } = useLingui();

	return (
		<div
			aria-hidden="true"
			className="overflow-hidden rounded-xl border border-border bg-[#0b0b0b]"
		>
			<p className="border-border border-b px-5 py-3 font-mono text-foreground/90 text-xs">
				src/hotkeys/useHotkeys.ts
			</p>
			<div className="py-3">
				<DiffLines lines={LINES} />
				<div className="my-3 mr-4 ml-4 rounded-xl border border-border bg-background p-4 text-[13px] sm:ml-14">
					<p className="font-mono text-muted-foreground text-xs">
						{t({ message: `Lines ${SELECTION.start}–${SELECTION.end}` })}
					</p>
					<p className="mt-2 text-foreground text-sm">
						<Trans>
							Should this be scoped to the window instead of global?
						</Trans>
					</p>
					<div className="mt-4 flex flex-wrap items-center gap-x-2 gap-y-3">
						<span className="flex items-center gap-2 text-foreground">
							<AgentLogo agent="claude" />
							Claude Code
						</span>
						<span className="ml-auto flex gap-2">
							<MockButton>
								<Trans>Cancel</Trans>
							</MockButton>
							<MockButton primary>
								<Trans>Comment</Trans>
							</MockButton>
						</span>
					</div>
				</div>
				<DiffLines lines={LINES_AFTER} />
			</div>
		</div>
	);
}
