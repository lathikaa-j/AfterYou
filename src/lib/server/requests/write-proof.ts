import "server-only";
import { signJobCommand } from "@/lib/server/jobs/sign-command";

type RequestCommand = { id: string } & (
  | { operation: "decide"; decision: "APPROVED" | "REJECTED"; reason: string | null }
  | { operation: "save-draft"; expectedVersion: number; subject: string; body: string }
  | { operation: "handoff"; draftVersion: number; idempotencyKey: string }
  | { operation: "declare-submission"; confirmed: true; submittedAt: string }
  | { operation: "import-response"; receivedAt: string; body: string }
);

export function requireRequestWriteProof(owner: string, command: RequestCommand) {
  const proof = signJobCommand("afteryou.request_writes.v1", owner, command);
  if (!proof) throw new Error("Request writer signing is unavailable.");
  return proof;
}
