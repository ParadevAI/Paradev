import { afterAll, expect, test } from "bun:test";
import type { ApprovalRequest, Decision } from "@superset/chat/protocol";
import { mockNative } from "@/lib/testing/mockNative";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";

registerDom();
afterAll(unregisterDom);
mockNative({
	"@/components/ui/icon": { Icon: () => null },
	"@/components/ui/input": { Input: () => null },
	"@/lib/open-url": { openUrl: async () => true },
	"react-native-reanimated": {
		default: { View: ({ children }: React.PropsWithChildren) => children },
		FadeIn: { duration: () => undefined },
		LayoutAnimationConfig: ({ children }: React.PropsWithChildren) => children,
	},
});
const { act, render } = await import("@testing-library/react");
const { QuestionForm } = await import("./QuestionForm");

const form: NonNullable<ApprovalRequest["form"]> = {
	message: "Which database?",
	fields: [],
};
const approval: ApprovalRequest = {
	id: "approval-1",
	kind: "approval_request",
	startedAtMs: 1,
	targetItemId: null,
	title: "Which database?",
	status: "pending",
	form,
};

test("two taps before the form draws again send one answer", async () => {
	const sent: Decision[] = [];
	const view = render(
		<QuestionForm
			approval={approval}
			form={form}
			onRespond={async (_id, decision) => void sent.push(decision)}
		/>,
	);
	const submit = view.getByText("Submit");
	await act(async () => {
		submit.click();
		submit.click();
	});
	expect(sent).toEqual([{ type: "form", values: {} }]);
});
