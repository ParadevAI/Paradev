import { z } from "zod";

export const automationIdInput = z.string().uuid().describe("Automation UUID.");
