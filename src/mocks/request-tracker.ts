import { parseRequestPage, toRequestPage } from "@/lib/requests/tracker";
import { readMockMonitoring } from "./request-monitoring";
import { MockApiError, type MockState } from "./state";

export function readMockRequestHistory(state: MockState, url: URL) {
  state.requireAuth();
  const page = parseRequestPage(url);
  if (!page) throw new MockApiError("VALIDATION", 400);
  const rows = (state.scenario === "empty" ? [] : state.requests).flatMap(item => {
    try {
      return [readMockMonitoring(state, item.id).request];
    } catch (error) {
      if (error instanceof MockApiError && error.status === 404) return [];
      throw error;
    }
  }).filter(item => {
    const after = page.after;
    return (!page.status || item.status === page.status) && (!after || item.preparedAt < after.preparedAt ||
      (item.preparedAt === after.preparedAt && item.id < after.id));
  }).sort((a, b) => b.preparedAt.localeCompare(a.preparedAt) || b.id.localeCompare(a.id));
  return toRequestPage(rows, page);
}
