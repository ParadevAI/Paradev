import { GoGitPullRequest } from "react-icons/go";
import { LuCircleCheck } from "react-icons/lu";
import type { WorkspaceState } from "@/lib/workspace-states";

const GLYPHS = {
	working: (
		<span className="size-[11px] bg-[conic-gradient(from_270deg_at_3px_3px,currentColor_90deg,transparent_0)] bg-size-[4px_4px] text-amber-500" />
	),
	attention: <span className="size-2 rounded-full bg-yellow-500" />,
	finished: <span className="size-2 rounded-full bg-success" />,
	review: <GoGitPullRequest className="size-3 text-sky-500" />,
	merged: <LuCircleCheck className="size-3 text-violet-500" />,
} satisfies Record<WorkspaceState, React.ReactNode>;

interface StateGlyphProps {
	state: WorkspaceState;
}

export function StateGlyph({ state }: StateGlyphProps) {
	return (
		<span
			aria-hidden="true"
			className="flex size-3 shrink-0 items-center justify-center"
		>
			{GLYPHS[state]}
		</span>
	);
}
