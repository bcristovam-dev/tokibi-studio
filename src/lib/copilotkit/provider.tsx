"use client";

import { CopilotKit } from "@copilotkit/react-core";
import "@copilotkit/react-ui/styles.css";
import type { ReactNode } from "react";

interface TokibiCopilotProviderProps {
  children: ReactNode;
  agent?: string;
}

export function TokibiCopilotProvider({
  children,
  agent = "tokibiAssistant",
}: TokibiCopilotProviderProps) {
  return (
    <CopilotKit runtimeUrl="/api/copilotkit" agent={agent}>
      {children}
    </CopilotKit>
  );
}
