import { afterEach, expect, mock, test } from "bun:test";
import { useAutoContinue } from "../useAutoContinue";
import { useConnectionProgress } from "./useConnectionProgress";

const { cleanup, fireEvent, render } = await import("@testing-library/react");

afterEach(cleanup);

test("a login completed during a policy block continues once when access returns", () => {
	const send = mock(() => {});
	function Card({
		progress,
		connected,
	}: {
		progress: ReturnType<typeof useConnectionProgress>;
		connected: boolean;
	}) {
		useAutoContinue({
			startedHere: progress.startedHere,
			latest: true,
			canContinue:
				connected &&
				progress.initiallySatisfied === false &&
				!progress.continued,
			onContinue: () => {
				progress.setContinued(true);
				send();
			},
		});
		return (
			<button
				type="button"
				onClick={() => {
					progress.setInitiallySatisfied(false);
					progress.setStartedHere(true);
				}}
			/>
		);
	}
	function Prompt({
		allowed,
		connected,
	}: {
		allowed: boolean;
		connected: boolean;
	}) {
		const progress = useConnectionProgress();
		return allowed ? <Card progress={progress} connected={connected} /> : null;
	}
	const { getByRole, rerender } = render(<Prompt allowed connected={false} />);
	fireEvent.click(getByRole("button"));
	rerender(<Prompt allowed={false} connected />);
	expect(send).not.toHaveBeenCalled();
	rerender(<Prompt allowed connected />);
	expect(send).toHaveBeenCalledTimes(1);
	rerender(<Prompt allowed={false} connected />);
	rerender(<Prompt allowed connected />);
	expect(send).toHaveBeenCalledTimes(1);
});
