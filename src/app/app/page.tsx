import { redirect } from "next/navigation";
import { getVerifiedUser } from "@/lib/server/auth";
import { LogoutButton } from "@/components/logout-button";
export default async function AppHome() {
  const user = await getVerifiedUser();
  if (!user) redirect("/login");
  return <main className="mx-auto max-w-3xl p-8"><h1 className="text-2xl font-semibold">Your account</h1><p>Signed in as {user.email}</p><LogoutButton /></main>;
}
