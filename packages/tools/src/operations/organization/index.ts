import type { AnyOperation } from "../../operation";
import { organizationMembersList } from "./members-list";

export const ORGANIZATION_OPERATIONS: AnyOperation[] = [
	organizationMembersList,
];
