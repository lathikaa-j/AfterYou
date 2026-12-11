import { setupWorker } from "msw/browser";
import { handlers } from "./handlers";
import { mockState } from "./state";
try { const saved = sessionStorage.getItem("afteryou.synthetic.mock"); if (saved) Object.assign(mockState, JSON.parse(saved)); } catch { sessionStorage.removeItem("afteryou.synthetic.mock"); }
export const worker = setupWorker(...handlers);
