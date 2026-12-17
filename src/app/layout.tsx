import type { Metadata } from "next";
import { Inter } from "next/font/google";
import type { ReactNode } from "react";
import { TokibiCopilotProvider } from "@/lib/copilotkit/provider";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
});

export const metadata: Metadata = {
  title: "Tokibi Studio",
  description:
    "Plataforma self-service nativa de agentes de IA: API Studio, DataSets semânticos, Dashboards Generative UI e Automações com HITL.",
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="pt-BR" className={inter.variable}>
      <body className="min-h-screen font-sans">
        <TokibiCopilotProvider>{children}</TokibiCopilotProvider>
      </body>
    </html>
  );
}
