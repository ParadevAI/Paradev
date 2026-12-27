import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { DiagramLightbox } from "./DiagramLightbox";

function diagram(width: number, height: number, boxes: number): string {
	const step = width / boxes;
	const shapes = Array.from(
		{ length: boxes },
		(_, index) =>
			`<rect x="${index * step + 8}" y="${height / 2 - 20}" width="${step - 16}" height="40" rx="6" fill="#dbeafe" stroke="#2563eb"/><text x="${index * step + step / 2}" y="${height / 2 + 5}" text-anchor="middle" font-size="14" font-family="system-ui">Step ${index + 1}</text>`,
	).join("");
	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">${shapes}</svg>`;
}

const meta = {
	title: "Chat/DiagramLightbox",
	component: DiagramLightbox,
	args: { svg: diagram(480, 160, 4), label: "Diagram", onClose: fn() },
} satisfies Meta<typeof DiagramLightbox>;

export default meta;
type Story = StoryObj<typeof meta>;

const dialog = async () => {
	const element = await within(document.body).findByRole("dialog", {
		name: "Diagram",
	});
	await waitFor(() => expect(element).toBeVisible());
	return within(element);
};

const scale = () =>
	Number(
		document
			.querySelector("[data-diagram-scale]")
			?.getAttribute("data-diagram-scale"),
	);

export const Fit: Story = {};

export const WidePipeline: Story = { args: { svg: diagram(3200, 160, 16) } };

export const TallDiagram: Story = { args: { svg: diagram(200, 2400, 1) } };

export const ZoomInToMax: Story = {
	play: async () => {
		const view = await dialog();
		const zoomIn = view.getByRole("button", { name: "Zoom in" });
		for (let step = 0; step < 12 && !zoomIn.hasAttribute("disabled"); step++) {
			await userEvent.click(zoomIn);
		}
		await expect(zoomIn).toBeDisabled();
		await expect(scale()).toBe(4);
	},
};

export const ZoomOutToMin: Story = {
	play: async () => {
		const view = await dialog();
		const zoomOut = view.getByRole("button", { name: "Zoom out" });
		for (let step = 0; step < 12 && !zoomOut.hasAttribute("disabled"); step++) {
			await userEvent.click(zoomOut);
		}
		await expect(zoomOut).toBeDisabled();
		await expect(scale()).toBe(0.25);
	},
};

export const ResetZoom: Story = {
	play: async () => {
		const view = await dialog();
		const fitted = scale();
		await userEvent.click(view.getByRole("button", { name: "Zoom in" }));
		await expect(scale()).not.toBe(fitted);
		await userEvent.click(view.getByRole("button", { name: /Reset zoom/ }));
		await expect(scale()).toBe(fitted);
	},
};

export const EscapeCloses: Story = {
	play: async ({ args }) => {
		await dialog();
		await userEvent.keyboard("{Escape}");
		await expect(args.onClose).toHaveBeenCalled();
	},
};
