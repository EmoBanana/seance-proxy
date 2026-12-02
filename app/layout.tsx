import type { ReactNode } from "react";
import { Shell } from "@/components/shell/shell";
import { SeanceProvider } from "@/lib/seance-context";
import "./globals.css";

export const metadata = { title: "Séance Proxy" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen font-sans">
        <SeanceProvider>
          <Shell>{children}</Shell>
        </SeanceProvider>
      </body>
    </html>
  );
}
