import { redirect } from "next/navigation";
import { RequestTracker } from "@/components/requests/tracker";
import { isMockApiEnabled } from "@/lib/client/config";
import { getVerifiedUser } from "@/lib/server/auth";

export default async function RequestsPage() {
  const mock = process.env.NODE_ENV !== "production" && isMockApiEnabled();
  if (!mock && !await getVerifiedUser()) redirect("/login?next=%2Frequests");
  return <RequestTracker simulated={mock} />;
}
