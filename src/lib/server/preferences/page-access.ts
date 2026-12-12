import "server-only";
import { redirect } from "next/navigation";
import { isMockApiEnabled } from "@/lib/client/config";
import { getVerifiedUser } from "@/lib/server/auth";

export async function requirePreferencesPageAccess() {
  const developmentMock = process.env.NODE_ENV !== "production" && isMockApiEnabled();
  if (!developmentMock && !(await getVerifiedUser())) {
    redirect("/login?next=%2Fpreferences");
  }
}
