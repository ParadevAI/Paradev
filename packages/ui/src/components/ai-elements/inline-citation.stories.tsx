import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import {
	InlineCitation,
	InlineCitationCard,
	InlineCitationCardBody,
	InlineCitationCardTrigger,
	InlineCitationCarousel,
	InlineCitationCarouselContent,
	InlineCitationCarouselHeader,
	InlineCitationCarouselIndex,
	InlineCitationCarouselItem,
	InlineCitationCarouselNext,
	InlineCitationCarouselPrev,
	InlineCitationQuote,
	InlineCitationSource,
	InlineCitationText,
} from "./inline-citation";

type Source = {
	title: string;
	url: string;
	description: string;
	quote?: string;
};

const SOURCES: Source[] = [
	{
		title: "useSyncExternalStore",
		url: "https://react.dev/reference/react/useSyncExternalStore",
		description:
			"A React Hook that lets you subscribe to an external store. It takes a subscribe function and a getSnapshot function.",
		quote: "The store snapshot returned by getSnapshot must be immutable.",
	},
	{
		title: "Subscribing to an external store",
		url: "https://react.dev/learn/you-might-not-need-an-effect#subscribing-to-an-external-store",
		description:
			"Although it is common to use Effects for this, React has a purpose-built Hook for subscribing to an external store.",
	},
	{
		title: "Discussion: tearing in concurrent rendering",
		url: "https://github.com/reactwg/react-18/discussions/69",
		description:
			"Explains why a store that changes during a render can make two components show different values.",
	},
];

type CitationProps = {
	sources: Source[];
	defaultOpen?: boolean;
};

function Citation({ sources, defaultOpen }: CitationProps) {
	return (
		<p className="leading-relaxed">
			Read the attachment list with a store subscription, not an effect.{" "}
			<InlineCitation>
				<InlineCitationText>
					React re-renders the component when the snapshot changes, and the
					snapshot must not be a new array on every call.
				</InlineCitationText>
				<InlineCitationCard defaultOpen={defaultOpen}>
					<InlineCitationCardTrigger
						sources={sources.map((source) => source.url)}
					/>
					<InlineCitationCardBody>
						<InlineCitationCarousel>
							<InlineCitationCarouselHeader>
								<InlineCitationCarouselPrev />
								<InlineCitationCarouselNext />
								<InlineCitationCarouselIndex />
							</InlineCitationCarouselHeader>
							<InlineCitationCarouselContent>
								{sources.map((source) => (
									<InlineCitationCarouselItem key={source.url}>
										<InlineCitationSource
											description={source.description}
											title={source.title}
											url={source.url}
										/>
										{source.quote && (
											<InlineCitationQuote>{source.quote}</InlineCitationQuote>
										)}
									</InlineCitationCarouselItem>
								))}
							</InlineCitationCarouselContent>
						</InlineCitationCarousel>
					</InlineCitationCardBody>
				</InlineCitationCard>
			</InlineCitation>{" "}
			The empty list is one shared constant for that reason.
		</p>
	);
}

const meta = {
	title: "AI Elements/InlineCitation",
	component: Citation,
	args: { sources: SOURCES },
	decorators: [
		(Story) => (
			<div className="min-h-96 bg-background p-8 text-sm text-foreground">
				<div className="mx-auto max-w-2xl">
					<Story />
				</div>
			</div>
		),
	],
} satisfies Meta<typeof Citation>;

export default meta;
type Story = StoryObj<typeof meta>;

const cardIsOpen: Story["play"] = async () => {
	await waitFor(() =>
		expect(
			within(document.body).getByText("useSyncExternalStore"),
		).toBeVisible(),
	);
};

export const Closed: Story = {
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).getByText(/\+2$/).textContent).toBe(
			"react.dev +2",
		);
	},
};

export const Open: Story = {
	args: { defaultOpen: true },
	play: async (context) => {
		await cardIsOpen(context);
		await waitFor(() =>
			expect(within(document.body).getByText("1/3")).toBeVisible(),
		);
	},
};

export const SecondSource: Story = {
	args: { defaultOpen: true },
	play: async (context) => {
		await cardIsOpen(context);
		const body = within(document.body);
		await waitFor(() => expect(body.getByText("1/3")).toBeVisible());
		await userEvent.click(body.getByRole("button", { name: "Next" }));
		await waitFor(() => expect(body.getByText("2/3")).toBeVisible());
	},
};

export const SingleSource: Story = {
	args: { defaultOpen: true, sources: SOURCES.slice(0, 1) },
	play: cardIsOpen,
};

export const SourceIsNotAUrl: Story = {
	args: {
		sources: [
			{
				title: "docs/storybook.md",
				url: "docs/storybook.md, section Interactions",
				description: "Wait for a result with findBy or waitFor.",
			},
		],
	},
	play: async ({ canvasElement }) => {
		const label = within(canvasElement).getByText(
			"docs/storybook.md, section Interactions",
		);
		await expect(getComputedStyle(label).textOverflow).toBe("ellipsis");
	},
};

export const NoSources: Story = {
	args: { sources: [] },
};
