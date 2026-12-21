import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ResultsDashboard } from "@/components/ResultsDashboard";
import { analyzeWorkloadCosts } from "@/lib/cost-engine";
import { getShareSnapshot } from "@/lib/storage";
import { formatUsd } from "@/lib/workload-store";

interface SharedResultPageProps {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({
  params,
}: SharedResultPageProps): Promise<Metadata> {
  const { id } = await params;
  const snapshot = await getShareSnapshot(id);

  if (!snapshot) {
    return {
      title: "Shared Report Not Found — Meterline",
      description:
        "Deterministic LLM API cost breakdown and optimization calculator.",
    };
  }

  const analysis = analyzeWorkloadCosts(snapshot.lines);
  const description = `Baseline ${formatUsd(
    analysis.totalBaselineMonthlyCost,
  )}/mo → Optimized ${formatUsd(
    analysis.totalOptimizedMonthlyCost,
  )}/mo (${analysis.totalSavingsPct.toFixed(1)}% active savings across ${
    snapshot.lines.length
  } workload${snapshot.lines.length === 1 ? "" : "s"}).`;

  return {
    title: `${snapshot.title} — Meterline`,
    description,
    openGraph: {
      title: `${snapshot.title} — Meterline`,
      description,
      type: "website",
    },
    twitter: {
      card: "summary_large_image",
      title: `${snapshot.title} — Meterline`,
      description,
    },
  };
}

async function SharedResultContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const snapshot = await getShareSnapshot(id);

  if (!snapshot) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-zinc-50 px-4">
        <div className="max-w-md rounded-xl border border-zinc-200 bg-white p-8 text-center shadow-xs">
          <h1 className="text-base font-semibold text-zinc-950">
            Shared report not found
          </h1>
          <p className="mt-2 text-xs leading-relaxed text-zinc-500">
            The snapshot <span className="font-mono text-zinc-700">{id}</span>{" "}
            may have expired or was created in a different environment.
          </p>
          <Link
            href="/"
            className="mt-5 inline-flex items-center justify-center rounded-lg bg-zinc-900 px-4 py-2 text-xs font-medium text-white hover:bg-zinc-800"
          >
            Open Meterline Calculator
          </Link>
        </div>
      </div>
    );
  }

  return (
    <ResultsDashboard
      initialLines={snapshot.lines}
      shareId={snapshot.id}
      shareTitle={snapshot.title}
      readOnly
    />
  );
}

function SharedResultFallback() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-50 px-4">
      <div className="rounded-xl border border-zinc-200 bg-white px-6 py-5 text-xs text-zinc-500 shadow-xs">
        Loading shared Meterline report…
      </div>
    </div>
  );
}

export default function SharedResultPage({ params }: SharedResultPageProps) {
  return (
    <Suspense fallback={<SharedResultFallback />}>
      <SharedResultContent params={params} />
    </Suspense>
  );
}
