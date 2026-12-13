import { z } from "zod";
import { Id, Page, RequestStatus, Timestamp, type PrivacyRequest } from "@/lib/contracts";

const cursorSchema = z.tuple([RequestStatus.nullable(), Timestamp, Id]);

export const requestStatusLabels: Record<PrivacyRequest["status"], string> = {
  PREPARED: "Prepared / not sent",
  SUBMITTED: "Submitted / user-reported",
  ACKNOWLEDGED: "Acknowledged",
  PARTIAL: "Partial resolution",
  COMPANY_CONFIRMED: "Company claim of completion / unverified",
  FAILED: "Failed",
  UNRESOLVED: "Unresolved",
};

function encodeCursor(parts: z.infer<typeof cursorSchema>) {
  return btoa(JSON.stringify(parts)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function parseRequestPage(url: URL) {
  const limits = url.searchParams.getAll("limit");
  const cursors = url.searchParams.getAll("cursor");
  const statuses = url.searchParams.getAll("status");
  const [rawLimit] = limits;
  const [cursor] = cursors;
  if (limits.length > 1 || cursors.length > 1 || statuses.length > 1 ||
      (rawLimit !== undefined && !/^[1-9]\d{0,2}$/.test(rawLimit))) return null;
  const limit = Page.shape.limit.safeParse(rawLimit === undefined ? undefined : Number(rawLimit));
  const status = RequestStatus.nullable().safeParse(statuses[0] ?? null);
  if (!limit.success || !status.success) return null;
  if (cursor === undefined) return { limit: limit.data, status: status.data, after: null };
  if (!/^[A-Za-z0-9_-]{1,256}$/.test(cursor)) return null;
  try {
    const parts = cursorSchema.safeParse(JSON.parse(atob(cursor.replace(/-/g, "+").replace(/_/g, "/"))));
    if (!parts.success || parts.data[0] !== status.data || encodeCursor(parts.data) !== cursor) return null;
    return { limit: limit.data, status: status.data, after: { preparedAt: parts.data[1], id: parts.data[2] } };
  } catch {
    return null;
  }
}

export type RequestPage = NonNullable<ReturnType<typeof parseRequestPage>>;

export function toRequestPage(rows: PrivacyRequest[], { limit, status }: RequestPage) {
  const items = rows.slice(0, limit);
  const tail = items.at(-1);
  const hasMore = rows.length > limit && tail !== undefined;
  return { items, page: { limit, hasMore, cursor: hasMore ? encodeCursor([status, tail.preparedAt, tail.id]) : null } };
}
