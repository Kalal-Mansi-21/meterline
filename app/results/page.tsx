import type { Metadata } from "next";
import { ResultsDashboard } from "@/components/ResultsDashboard";

export const metadata: Metadata = {
  title: "Results Dashboard — Meterline",
  description:
    "Interactive LLM API cost breakdown charts, 6-provider model comparison matrix, and shareable optimization reports.",
};

export default function ResultsPage() {
  return <ResultsDashboard />;
}

