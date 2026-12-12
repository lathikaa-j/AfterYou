"use client";
import { Handle, Position, type NodeProps } from "@xyflow/react";
import type { FootprintNode } from "@/lib/discovery/footprint-graph";

export function PersonNode({ data }: NodeProps<FootprintNode>) {
  return <div className="rounded border-2 border-slate-700 bg-white px-5 py-3 font-semibold shadow-sm">
    <Handle type="source" position={Position.Right} isConnectable={false} />{data.label}
  </div>;
}
export function ServiceNode({ data }: NodeProps<FootprintNode>) {
  return <div className={`max-w-48 rounded border bg-white px-3 py-2 text-left shadow-sm ${data.selected ? "border-slate-900 ring-2 ring-slate-400" : "border-slate-400"}`}>
    <Handle type="target" position={Position.Left} isConnectable={false} />
    <div className="font-medium break-words">{data.label}</div><div className="text-xs">{data.relationship || "UNKNOWN"}</div>
  </div>;
}
