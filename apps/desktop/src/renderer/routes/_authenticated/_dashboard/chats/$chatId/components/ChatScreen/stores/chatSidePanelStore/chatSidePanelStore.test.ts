import { beforeEach, expect, test } from "bun:test";
import {
	DEFAULT_SIDE_PANEL_WIDTH,
	MAX_SIDE_PANEL_WIDTH,
	MIN_SIDE_PANEL_WIDTH,
	useChatSidePanelStore,
} from "./chatSidePanelStore";

beforeEach(() =>
	useChatSidePanelStore.setState({
		width: DEFAULT_SIDE_PANEL_WIDTH,
		page: "home",
	}),
);

test("the width stays between the narrowest and the widest panel", () => {
	const { setWidth } = useChatSidePanelStore.getState();
	setWidth(100);
	expect(useChatSidePanelStore.getState().width).toBe(MIN_SIDE_PANEL_WIDTH);
	setWidth(5000);
	expect(useChatSidePanelStore.getState().width).toBe(MAX_SIDE_PANEL_WIDTH);
	setWidth(512.4);
	expect(useChatSidePanelStore.getState().width).toBe(512);
});
