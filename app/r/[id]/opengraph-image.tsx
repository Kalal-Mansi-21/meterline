import { ImageResponse } from "next/og";
import { analyzeWorkloadCosts } from "@/lib/cost-engine";
import { getShareSnapshot } from "@/lib/storage";
import { formatUsd } from "@/lib/workload-store";

export const alt = "Meterline LLM API Cost Breakdown";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

export default async function OpenGraphImage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const snapshot = await getShareSnapshot(id);

  if (!snapshot) {
    return new ImageResponse(
      (
        <div
          style={{
            width: "100%",
            height: "100%",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            backgroundColor: "#fafafa",
            padding: "56px 64px",
            fontFamily: "sans-serif",
            color: "#09090b",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
            <div
              style={{
                width: "40px",
                height: "40px",
                borderRadius: "10px",
                backgroundColor: "#09090b",
                color: "#ffffff",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "20px",
                fontWeight: 700,
              }}
            >
              M
            </div>
            <div style={{ fontSize: "28px", fontWeight: 700 }}>Meterline</div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
            <div style={{ fontSize: "52px", fontWeight: 700, lineHeight: 1.1 }}>
              Deterministic LLM API Cost Optimizer
            </div>
            <div style={{ fontSize: "24px", color: "#52525b" }}>
              Compare 18 models across 6 providers with prompt caching, batch
              APIs, and tier downgrades.
            </div>
          </div>

          <div style={{ fontSize: "18px", color: "#71717a" }}>
            meterline · zero LLM math · auditable token economics
          </div>
        </div>
      ),
      { ...size },
    );
  }

  const analysis = analyzeWorkloadCosts(snapshot.lines);
  const combinedSavings =
    analysis.totalMonthlySavings + analysis.savingsBreakdown.downgrade;
  const combinedSavingsPct =
    analysis.totalBaselineMonthlyCost > 0
      ? (combinedSavings / analysis.totalBaselineMonthlyCost) * 100
      : 0;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: "#fafafa",
          padding: "52px 60px",
          fontFamily: "sans-serif",
          color: "#09090b",
        }}
      >
        {/* Top brand bar */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
            <div
              style={{
                width: "40px",
                height: "40px",
                borderRadius: "10px",
                backgroundColor: "#09090b",
                color: "#ffffff",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: "20px",
                fontWeight: 700,
              }}
            >
              M
            </div>
            <div style={{ fontSize: "26px", fontWeight: 700 }}>Meterline</div>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              borderRadius: "9999px",
              border: "1px solid #e4e4e7",
              backgroundColor: "#ffffff",
              padding: "8px 18px",
              fontSize: "18px",
              color: "#52525b",
            }}
          >
            {snapshot.lines.length} Workload
            {snapshot.lines.length === 1 ? "" : "s"}
            {snapshot.id.startsWith("s1_")
              ? " · Shared Snapshot"
              : ` · Snapshot #${snapshot.id}`}
          </div>
        </div>

        {/* Title */}
        <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
          <div style={{ fontSize: "42px", fontWeight: 700, lineHeight: 1.15 }}>
            {snapshot.title}
          </div>
          <div style={{ fontSize: "22px", color: "#52525b" }}>
            Deterministic monthly spend breakdown across 6 providers
          </div>
        </div>

        {/* 3 KPI cards */}
        <div style={{ display: "flex", gap: "24px", width: "100%" }}>
          <div
            style={{
              flex: 1,
              display: "flex",
              flexDirection: "column",
              backgroundColor: "#ffffff",
              border: "1px solid #e4e4e7",
              borderRadius: "16px",
              padding: "28px",
            }}
          >
            <div style={{ fontSize: "18px", color: "#71717a" }}>
              Total Monthly Spend
            </div>
            <div
              style={{
                fontSize: "44px",
                fontWeight: 700,
                marginTop: "10px",
                color: "#09090b",
              }}
            >
              {formatUsd(analysis.totalBaselineMonthlyCost)}
            </div>
            <div style={{ fontSize: "16px", color: "#71717a", marginTop: "8px" }}>
              Baseline ({formatUsd(analysis.totalBaselineAnnualCost)}/yr)
            </div>
          </div>

          <div
            style={{
              flex: 1,
              display: "flex",
              flexDirection: "column",
              backgroundColor: "#ffffff",
              border: "1px solid #e4e4e7",
              borderRadius: "16px",
              padding: "28px",
            }}
          >
            <div style={{ fontSize: "18px", color: "#71717a" }}>
              Optimized Spend
            </div>
            <div
              style={{
                fontSize: "44px",
                fontWeight: 700,
                marginTop: "10px",
                color: "#09090b",
              }}
            >
              {formatUsd(analysis.totalOptimizedMonthlyCost)}
            </div>
            <div style={{ fontSize: "16px", color: "#71717a", marginTop: "8px" }}>
              Active plan ({formatUsd(analysis.totalOptimizedAnnualCost)}/yr)
            </div>
          </div>

          <div
            style={{
              flex: 1,
              display: "flex",
              flexDirection: "column",
              backgroundColor: "#ecfdf5",
              border: "1px solid #a7f3d0",
              borderRadius: "16px",
              padding: "28px",
            }}
          >
            <div style={{ fontSize: "18px", color: "#047857" }}>
              Estimated Savings
            </div>
            <div
              style={{
                fontSize: "44px",
                fontWeight: 700,
                marginTop: "10px",
                color: "#065f46",
              }}
            >
              {combinedSavingsPct.toFixed(1)}%
            </div>
            <div style={{ fontSize: "16px", color: "#047857", marginTop: "8px" }}>
              Up to {formatUsd(combinedSavings)}/mo saved
            </div>
          </div>
        </div>

        {/* Footer */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            fontSize: "18px",
            color: "#71717a",
          }}
        >
          <span>100% Deterministic Cost Engine · Zero LLM Math</span>
          <span>meterline</span>
        </div>
      </div>
    ),
    { ...size },
  );
}

