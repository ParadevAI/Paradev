import { afterAll, expect, test } from "bun:test";
import { mockNative } from "@/lib/testing/mockNative";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";

registerDom();
afterAll(unregisterDom);

let session = { user: { id: "maya" }, session: { activeOrganizationId: "a" } };
mockNative({
	"@/lib/auth/client": { useSession: () => ({ data: session }) },
});
const { useState } = await import("react");
const { fireEvent, render } = await import("@testing-library/react");
const { useDraftKeys } = await import(
	"@/screens/(authenticated)/hooks/useDraftKeys"
);
const { useComposerDraftsStore } = await import(
	"@/screens/(authenticated)/stores/composerDraftsStore"
);
const { ComposerDraftScope } = await import("./ComposerDraftScope");

function Composer() {
	const key = useDraftKeys().home;
	const { draftsByKey, setText } = useComposerDraftsStore.getState();
	const [initialDraft] = useState(draftsByKey[key]?.text);
	return (
		<textarea
			defaultValue={initialDraft}
			onChange={(event) => setText(key, event.target.value)}
		/>
	);
}

const Home = () => (
	<ComposerDraftScope draftKey={useDraftKeys().home}>
		<Composer />
	</ComposerDraftScope>
);

test("a new user or organization gets a new composer with its own draft", () => {
	const view = render(<Home />);
	const composer = () => view.getByRole<HTMLTextAreaElement>("textbox");
	const signedInAs = (userId: string, organizationId: string) => {
		session = {
			user: { id: userId },
			session: { activeOrganizationId: organizationId },
		};
		view.rerender(<Home />);
		return composer().value;
	};
	fireEvent.change(composer(), { target: { value: "maya in a" } });

	expect(signedInAs("maya", "b")).toBe("");
	expect(signedInAs("leo", "a")).toBe("");
	expect(signedInAs("maya", "a")).toBe("maya in a");
});
