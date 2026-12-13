"use client";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { z } from "zod";
import { Relationship } from "@/lib/contracts";

type Row = { label: z.infer<typeof Relationship>; count: number };
export function RelationshipChart({ rows }: { rows: Row[] }) {
  return <div role="img" aria-label="Bar chart of discovered services by relationship" className="h-56 w-full min-w-0">
    <ResponsiveContainer width="100%" height="100%"><BarChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 32 }}>
      <XAxis dataKey="label" angle={-25} textAnchor="end" interval={0} height={58} tick={{ fontSize: 11 }} />
      <YAxis allowDecimals={false} width={32} />
      <Tooltip formatter={(value: number) => [value, "Services"]} />
      <Bar dataKey="count" fill="var(--ay-chart-1)" />
    </BarChart></ResponsiveContainer>
  </div>;
}
