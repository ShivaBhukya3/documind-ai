import type { Metadata } from "next"
import "./globals.css"
import { Sidebar } from "@/components/layout/sidebar"
import { Toaster } from "@/components/ui/sonner"
import { WorkspaceProvider } from "@/components/workspace"

export const metadata: Metadata = {
  title: "DocuMind AI · Document workspace",
  description: "Ask questions about your documents and check the original passages behind each answer.",
}
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>
    <WorkspaceProvider>
      <div className="shell"><Sidebar /><main>{children}</main></div>
      <Toaster position="top-center" />
    </WorkspaceProvider>
  </body></html>
}
