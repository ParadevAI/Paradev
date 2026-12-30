import { afterEach, expect, test } from "bun:test";
import { useState } from "react";
import { useHasPanelRoom } from "./useHasPanelRoom";

(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const { cleanup, render } = await import("@testing-library/react");

afterEach(cleanup);

function Pane({ width }: { width: number }) {
	const [host, setHost] = useState<HTMLElement | null>(null);
	const hasRoom = useHasPanelRoom(host);
	return (
		<div
			ref={(node) => {
				if (node) Object.defineProperty(node, "clientWidth", { value: width });
				setHost(node);
			}}
			data-has-room={hasRoom}
		/>
	);
}

test("a pane knows if the panel fits before the first frame", () => {
	const hasRoom = (width: number) =>
		(render(<Pane width={width} />).container.firstChild as HTMLElement).dataset
			.hasRoom;
	expect(hasRoom(1600)).toBe("true");
	expect(hasRoom(900)).toBe("false");
});
