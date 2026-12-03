import type { ReactNode } from "react";
import { SeanceProvider } from "@/lib/seance-context";
import "./globals.css";

export const metadata = { title: "Séance Proxy · The Midnight Exchange" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen font-sans">
        <SeanceProvider>{children}</SeanceProvider>
      </body>
    </html>
  );
}
