"use client";
import { Handle, Position, type NodeProps } from "@xyflow/react";
import type { FootprintNode } from "@/lib/discovery/footprint-graph";

export function PersonNode({ data }: NodeProps<FootprintNode>) {
  return <div className="rounded-[20px] border-2 border-ay-cobalt bg-white px-5 py-3 font-semibold shadow-ay-card">
    <Handle type="source" position={Position.Right} isConnectable={false} />{data.label}
  </div>;
}
export function ServiceNode({ data }: NodeProps<FootprintNode>) {
  return <div className={`max-w-48 rounded-xl border bg-white px-3 py-2 text-left shadow-ay-card ${data.selected ? "border-ay-cobalt ring-2 ring-ay-cobalt" : "border-ay-border"}`}>
    <Handle type="target" position={Position.Left} isConnectable={false} />
    <div className="font-medium break-words">{data.label}</div><div className="text-sm text-ay-muted">{data.relationship || "UNKNOWN"}</div>
  </div>;
}
