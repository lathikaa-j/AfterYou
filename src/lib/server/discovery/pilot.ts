import "server-only";
import { Id } from "@/lib/contracts";

export function isAgentPilotOwner(owner: string): boolean {
  const pilot = Id.safeParse(process.env.AFTERYOU_AGENT_PILOT_OWNER_ID);
  return pilot.success && pilot.data.toLowerCase() === owner.toLowerCase();
}
