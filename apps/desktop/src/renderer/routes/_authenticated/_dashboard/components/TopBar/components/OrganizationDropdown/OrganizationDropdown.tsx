import { Trans, useLingui } from "@lingui/react/macro";
import { Avatar } from "@superset/ui/atoms/Avatar";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuShortcut,
	DropdownMenuSub,
	DropdownMenuSubContent,
	DropdownMenuSubTrigger,
	DropdownMenuTrigger,
} from "@superset/ui/dropdown-menu";
import { toast } from "@superset/ui/sonner";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { FiUsers } from "react-icons/fi";
import {
	HiCheck,
	HiOutlineArrowRightOnRectangle,
	HiOutlineArrowsRightLeft,
	HiOutlineCog6Tooth,
	HiOutlinePlus,
	HiOutlineWindow,
} from "react-icons/hi2";
import { useCurrentPlan } from "renderer/hooks/useCurrentPlan";
import { useSignOut } from "renderer/hooks/useSignOut";
import { useHotkeyDisplay } from "renderer/hotkeys";
import { authClient } from "renderer/lib/auth-client";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { electronTrpc } from "renderer/lib/electron-trpc";
import { useCollections } from "renderer/routes/_authenticated/providers/CollectionsProvider";
import { HelpSubMenu } from "./components/HelpSubMenu";
import {
	OrganizationDropdownTrigger,
	type OrganizationDropdownVariant,
} from "./components/OrganizationDropdownTrigger";
import { PlanActions } from "./components/PlanActions";
import { SubmitPromptDialog } from "./components/SubmitPromptDialog";

export function OrganizationDropdown({
	variant = "topbar",
}: {
	variant?: OrganizationDropdownVariant;
}) {
	const { t } = useLingui();
	const { data: session } = authClient.useSession();
	const settingsShortcut = useHotkeyDisplay("OPEN_SETTINGS").text;
	const collections = useCollections();
	const signOut = useSignOut();
	const navigate = useNavigate();
	const [submitPromptOpen, setSubmitPromptOpen] = useState(false);
	const openNewWindow = electronTrpc.window.openNew.useMutation({
		onError: (error) =>
			toast.error(
				t({
					message: `Failed to open new window: ${error.message}`,
				}),
			),
	});

	// Per-window active org (from CollectionsProvider), not the shared session —
	// so the checkmark reflects what THIS window is showing.
	const activeOrganizationId = collections.activeOrganizationId;

	const { data: organizations } =
		cloudTrpc.organization.list.useQuery(undefined);

	const activeOrganization = organizations?.find(
		(o) => o.id === activeOrganizationId,
	);

	const userEmail = session?.user?.email;

	async function handleSignOut(): Promise<void> {
		await signOut();
	}

	const userName = session?.user?.name;
	const displayName =
		activeOrganization?.name ??
		userName ??
		t({
			message: "Organization",
		});

	const { plan: currentPlan, activePlan, isReady } = useCurrentPlan();
	const isPaid = currentPlan !== "free";
	const planName = activePlan?.planTier ?? currentPlan;
	const planLabel = isPaid
		? planName.charAt(0).toUpperCase() + planName.slice(1)
		: t({ message: "Free" });
	const triggerButton = (
		<OrganizationDropdownTrigger
			variant={variant}
			displayName={displayName}
			organizationName={activeOrganization?.name}
			organizationLogo={activeOrganization?.logo}
			userName={userName}
			userImage={session?.user?.image}
			planLabel={isPaid ? planLabel : null}
		/>
	);

	const contentAlign =
		variant === "topbar" || variant === "rail" ? "end" : "start";

	return (
		<>
			<DropdownMenu>
				<DropdownMenuTrigger asChild>{triggerButton}</DropdownMenuTrigger>
				<DropdownMenuContent
					align={contentAlign}
					side={variant === "rail" ? "right" : undefined}
					className={
						variant === "expanded"
							? "w-[var(--radix-dropdown-menu-trigger-width)] min-w-56"
							: "w-56"
					}
				>
					<PlanActions planLabel={isReady ? planLabel : null} />
					{variant === "rail" && (
						<>
							<DropdownMenuItem
								onSelect={() => navigate({ to: "/settings/account" })}
							>
								<HiOutlineCog6Tooth className="h-4 w-4" />
								<span>
									<Trans>Settings</Trans>
								</span>
								{settingsShortcut !== "Unassigned" && (
									<DropdownMenuShortcut>
										{settingsShortcut}
									</DropdownMenuShortcut>
								)}
							</DropdownMenuItem>
							<DropdownMenuSeparator />
						</>
					)}

					{/* Organization */}
					<DropdownMenuItem
						onSelect={() => navigate({ to: "/settings/organization" })}
					>
						<FiUsers className="h-4 w-4" />
						<span>
							<Trans>Manage members</Trans>
						</span>
					</DropdownMenuItem>
					{organizations && organizations.length > 0 && (
						<DropdownMenuSub>
							<DropdownMenuSubTrigger className="gap-2">
								<HiOutlineArrowsRightLeft className="h-4 w-4" />
								<span>
									<Trans>Switch organization</Trans>
								</span>
							</DropdownMenuSubTrigger>
							<DropdownMenuSubContent>
								{userEmail && (
									<DropdownMenuLabel className="font-normal text-muted-foreground text-xs">
										{userEmail}
									</DropdownMenuLabel>
								)}
								{organizations.map((organization) => (
									<DropdownMenuItem
										key={organization.id}
										onSelect={() =>
											collections.switchOrganization(organization.id)
										}
										className="gap-2"
									>
										<Avatar
											size="xs"
											fullName={organization.name}
											image={organization.logo}
											className="rounded-md"
										/>
										<span className="flex-1 truncate">{organization.name}</span>
										{organization.id === activeOrganization?.id && (
											<HiCheck className="h-4 w-4 text-primary" />
										)}
									</DropdownMenuItem>
								))}
								<DropdownMenuSeparator />
								<DropdownMenuItem
									onSelect={() => navigate({ to: "/create-organization" })}
								>
									<HiOutlinePlus className="h-4 w-4" />
									<span>
										<Trans>Create organization</Trans>
									</span>
								</DropdownMenuItem>
							</DropdownMenuSubContent>
						</DropdownMenuSub>
					)}

					<DropdownMenuItem
						onSelect={() =>
							openNewWindow.mutate({ source: "organization_menu" })
						}
					>
						<HiOutlineWindow className="h-4 w-4" />
						<span>
							<Trans>New window</Trans>
						</span>
					</DropdownMenuItem>

					<HelpSubMenu onSubmitPrompt={() => setSubmitPromptOpen(true)} />

					<DropdownMenuSeparator />

					{/* Account */}
					<DropdownMenuItem onSelect={handleSignOut} className="gap-2">
						<HiOutlineArrowRightOnRectangle className="h-4 w-4" />
						<span>
							<Trans>Log out</Trans>
						</span>
					</DropdownMenuItem>
				</DropdownMenuContent>
			</DropdownMenu>
			<SubmitPromptDialog
				open={submitPromptOpen}
				onOpenChange={setSubmitPromptOpen}
			/>
		</>
	);
}
