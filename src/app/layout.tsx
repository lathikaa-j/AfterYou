import "./globals.css";
import { MockGate } from "@/components/mock-gate";
export const metadata = { title: "AfterYou", description: "Human supervised privacy management" };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body><MockGate>{children}</MockGate></body></html>;
}
