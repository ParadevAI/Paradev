import type { Decorator, Preview } from "@storybook/react-vite";
import { Toaster } from "@superset/ui/sonner";
import { WebStoryContext, type WebStoryParameters } from "./story-context";
import { StoryTRPCProvider } from "./trpc-react";

export const WEB_TITLE_PREFIX = "Web/";

const withWebStandIns: Decorator = (Story, context) => {
	if (!context.title.startsWith(WEB_TITLE_PREFIX)) return <Story />;
	const parameters: WebStoryParameters = context.parameters.web ?? {};
	return (
		<WebStoryContext value={parameters}>
			<StoryTRPCProvider answers={parameters.trpc ?? {}}>
				<div className="min-h-screen bg-background font-sans text-foreground antialiased">
					<Story />
				</div>
				<Toaster />
			</StoryTRPCProvider>
		</WebStoryContext>
	);
};

const preview: Preview = {
	decorators: [withWebStandIns],
};

export default preview;
