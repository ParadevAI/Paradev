import { Trans } from "@lingui/react/macro";
import { Check } from "lucide-react";
import type { ReactNode } from "react";
import { type DiffLine, DiffLines } from "../../../DiffLines";
import { playStep } from "../../../PlayOnView";

const FORM_DIFF: DiffLine[] = [
	{ text: "async function onSubmit(values) {" },
	{ text: "  const res = await signUp(values)" },
	{ text: "  if (!res.ok) {" },
	{ text: "    reset()", change: "remove" },
	{ text: "    setErrors(res.fields)", change: "add" },
	{ text: "    focus(firstError(res.fields))", change: "add" },
	{ text: "    return" },
	{ text: "  }" },
];

const TEST_DIFF: DiffLine[] = [
	{ text: 'test("keeps values on error", async () => {', change: "add" },
	{ text: '  await fill({ name: "Ada", email: taken })', change: "add" },
	{ text: "  await submit()", change: "add" },
	{ text: '  expect(field("name")).toHaveValue("Ada")', change: "add" },
	{ text: "})", change: "add" },
];

export function ThreadDiff() {
	return (
		<div className="hidden min-w-0 flex-1 md:block">
			<div className="flex h-[3.125rem] items-center justify-between gap-4 border-b border-border px-5 whitespace-nowrap">
				<span className="flex gap-[1.125rem] overflow-hidden text-muted-foreground">
					<span className="text-foreground">
						<Trans>Changes</Trans>
					</span>
					<span>
						<Trans>Checks</Trans>
					</span>
					<span>
						<Trans>Preview</Trans>
					</span>
				</span>
				<span className="font-mono text-[0.8125rem]">
					<span className="text-leaf">+34</span>{" "}
					<span className="text-ember-ink">−9</span>
				</span>
			</div>
			<FileHeader name="SignUpForm.tsx" status={<Trans>Viewed</Trans>} />
			<div className="py-2">
				<DiffLines step={8} lines={FORM_DIFF} />
			</div>
			<FileHeader name="SignUpForm.test.tsx" status={<Trans>New</Trans>} />
			<div className="border-b border-border py-2">
				<DiffLines step={13} lines={TEST_DIFF} />
			</div>
			<div className="px-[1.125rem] py-4">
				<p className="mb-1.5 text-[0.8125rem] text-muted-foreground">
					<Trans>Review agent</Trans>
				</p>
				<p style={playStep(18)} className="play-step flex items-center gap-2">
					<Check strokeWidth={1.5} className="size-[0.9375rem] text-leaf" />
					Handles two errors at once
				</p>
			</div>
		</div>
	);
}

function FileHeader({ name, status }: { name: string; status: ReactNode }) {
	return (
		<div className="flex items-center justify-between border-border border-y bg-[#faf9f6] px-[1.125rem] py-3 text-[0.8125rem] first-of-type:border-t-0">
			<span className="font-mono">{name}</span>
			<span className="text-muted-foreground">{status}</span>
		</div>
	);
}
