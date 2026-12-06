import { useCallback, useEffect, useMemo, useState } from 'react';
import { GitBranch, Search } from 'lucide-react';
import { apiFetch } from '../api/client';
import { DocumentPreviewModal } from '../components/DocumentPreviewModal';
import { useAuth } from '../context/AuthContext';

interface GraphNode {
  id: string;
  type: string;
  label: string;
  subtitle?: string;
  isSample?: boolean;
}

interface GraphEdge {
  id: string;
  source: string;
  target: string;
  relationshipType: string;
  evidence?: string;
}

const NODE_COLORS: Record<string, string> = {
  employee: '#38bdf8',
  project: '#8b5cf6',
  document: '#22d3ee',
  solution: '#34d399',
  decision: '#f59e0b',
  event: '#fb7185',
  knowledge_unit: '#94a3b8',
};

export function GraphPage() {
  const { activeOrganizationId } = useAuth();
  const [nodes, setNodes] = useState<GraphNode[]>([]);
  const [edges, setEdges] = useState<GraphEdge[]>([]);
  const [search, setSearch] = useState('');
  const [nodeType, setNodeType] = useState('');
  const [relationshipType, setRelationshipType] = useState('');
  const [selectedNode, setSelectedNode] = useState<GraphNode | null>(null);
  const [previewDocId, setPreviewDocId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const loadGraph = useCallback(async () => {
    if (!activeOrganizationId) return;
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('search', search.trim());
      if (nodeType) qs.set('nodeType', nodeType);
      if (relationshipType) qs.set('relationshipType', relationshipType);

      const res = await apiFetch<{ nodes: GraphNode[]; edges: GraphEdge[] }>(
        `/graph?${qs.toString()}`
      );
      setNodes(res.nodes);
      setEdges(res.edges);
    } finally {
      setLoading(false);
    }
  }, [activeOrganizationId, nodeType, relationshipType, search]);

  useEffect(() => {
    loadGraph();
  }, [loadGraph]);

  // Deterministic circular/tiered layout so nodes never overlap wildly
  const positioned = useMemo(() => {
    const map = new Map<string, { x: number; y: number }>();
    const cx = 460;
    const cy = 280;
    const total = Math.max(1, nodes.length);
    nodes.forEach((n, idx) => {
      const ring = idx % 2 === 0 ? 190 : 105;
      const angle = (idx / total) * Math.PI * 2;
      map.set(n.id, {
        x: cx + Math.cos(angle) * ring,
        y: cy + Math.sin(angle) * ring,
      });
    });
    return map;
  }, [nodes]);

  const connectedEdges = useMemo(() => {
    if (!selectedNode) return [];
    return edges.filter((e) => e.source === selectedNode.id || e.target === selectedNode.id);
  }, [edges, selectedNode]);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-white flex items-center gap-2">
          <GitBranch className="h-6 w-6 text-emerald-400" />
          <span>Organizational Knowledge Graph</span>
        </h1>
        <p className="text-xs text-slate-400 mt-1">
          Interactive entity relationships generated directly from PostgreSQL records
        </p>
      </div>

      {/* Filters */}
      <div className="echo-surface rounded-2xl p-4 grid grid-cols-1 md:grid-cols-4 gap-3">
        <div className="md:col-span-2 relative">
          <Search className="h-4 w-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search nodes (projects, documents, decisions, employees)..."
            className="w-full pl-9 pr-3 py-2 text-xs rounded-lg bg-[#040905] border border-emerald-900/60 text-white"
          />
        </div>
        <select
          value={nodeType}
          onChange={(e) => setNodeType(e.target.value)}
          className="px-3 py-2 text-xs rounded-lg bg-[#040905] border border-emerald-900/60 text-white"
        >
          <option value="">All Node Types</option>
          <option value="project">Projects</option>
          <option value="document">Documents</option>
          <option value="solution">Technical Solutions</option>
          <option value="decision">Decisions</option>
          <option value="employee">Employees</option>
          <option value="event">Events</option>
        </select>
        <select
          value={relationshipType}
          onChange={(e) => setRelationshipType(e.target.value)}
          className="px-3 py-2 text-xs rounded-lg bg-[#040905] border border-emerald-900/60 text-white"
        >
          <option value="">All Relationships</option>
          <option value="created_by">Created By</option>
          <option value="related_to">Related To</option>
          <option value="decided_in">Decided In</option>
          <option value="solved_by">Solved By</option>
          <option value="mentioned_in">Mentioned In</option>
          <option value="connected_to">Connected To</option>
        </select>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Interactive SVG Canvas */}
        <div className="lg:col-span-2 echo-surface rounded-2xl p-4">
          {loading ? (
            <div className="h-[520px] flex items-center justify-center text-xs text-slate-400">
              Building graph from database...
            </div>
          ) : nodes.length === 0 ? (
            <div className="h-[520px] flex items-center justify-center text-xs text-slate-400">
              No nodes match your filter.
            </div>
          ) : (
            <svg viewBox="0 0 920 560" className="w-full h-[520px] rounded-xl bg-[#040905] border border-emerald-950/70">
              {edges.map((edge) => {
                const a = positioned.get(edge.source);
                const b = positioned.get(edge.target);
                if (!a || !b) return null;
                const isHighlighted =
                  selectedNode &&
                  (edge.source === selectedNode.id || edge.target === selectedNode.id);
                return (
                  <g key={edge.id}>
                    <line
                      x1={a.x}
                      y1={a.y}
                      x2={b.x}
                      y2={b.y}
                      stroke={isHighlighted ? '#22d3ee' : '#334155'}
                      strokeWidth={isHighlighted ? 2 : 1}
                      strokeOpacity={isHighlighted ? 0.9 : 0.55}
                    />
                    {isHighlighted && (
                      <text
                        x={(a.x + b.x) / 2}
                        y={(a.y + b.y) / 2 - 4}
                        fill="#67e8f9"
                        fontSize="10"
                        textAnchor="middle"
                      >
                        {edge.relationshipType}
                      </text>
                    )}
                  </g>
                );
              })}

              {nodes.map((node) => {
                const pos = positioned.get(node.id);
                if (!pos) return null;
                const color = NODE_COLORS[node.type] || '#94a3b8';
                const active = selectedNode?.id === node.id;
                return (
                  <g
                    key={node.id}
                    onClick={() => setSelectedNode(node)}
                    className="cursor-pointer"
                  >
                    <circle
                      cx={pos.x}
                      cy={pos.y}
                      r={active ? 18 : 13}
                      fill={color}
                      fillOpacity={0.22}
                      stroke={color}
                      strokeWidth={active ? 3 : 1.75}
                    />
                    <text
                      x={pos.x}
                      y={pos.y + 26}
                      fill="#e2e8f0"
                      fontSize="10"
                      textAnchor="middle"
                    >
                      {node.label.slice(0, 26)}
                    </text>
                  </g>
                );
              })}
            </svg>
          )}

          <div className="flex flex-wrap gap-3 mt-3 text-[11px] text-slate-400">
            {Object.entries(NODE_COLORS).map(([type, hex]) => (
              <span key={type} className="flex items-center gap-1.5 capitalize">
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: hex }} />
                {type.replace('_', ' ')}
              </span>
            ))}
          </div>
        </div>

        {/* Node Inspector */}
        <div className="echo-surface rounded-2xl p-5 space-y-4">
          <h2 className="text-sm font-semibold text-white">Node Details</h2>
          {!selectedNode ? (
            <p className="text-xs text-slate-400">
              Click any node in the graph to inspect its relationships and open source records.
            </p>
          ) : (
            <div className="space-y-4 text-xs">
              <div className="rounded-xl bg-[#040905] border border-emerald-950/70 p-3.5 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="uppercase text-[10px] font-semibold text-emerald-400">
                    {selectedNode.type}
                  </span>
                  {selectedNode.isSample && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300">
                      SAMPLE
                    </span>
                  )}
                </div>
                <div className="text-sm font-semibold text-white">{selectedNode.label}</div>
                {selectedNode.subtitle && (
                  <div className="text-slate-400">{selectedNode.subtitle}</div>
                )}

                {(selectedNode.type === 'document' || selectedNode.type === 'solution') && (
                  <button
                    type="button"
                    onClick={() => setPreviewDocId(selectedNode.id)}
                    className="mt-2 px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-400/40 text-emerald-200 font-medium"
                  >
                    Open Original Document →
                  </button>
                )}
              </div>

              <div className="space-y-2">
                <div className="text-[11px] font-semibold uppercase text-slate-400">
                  Connected Records ({connectedEdges.length})
                </div>
                {connectedEdges.map((e) => {
                  const otherId = e.source === selectedNode.id ? e.target : e.source;
                  const otherNode = nodes.find((n) => n.id === otherId);
                  return (
                    <button
                      key={e.id}
                      type="button"
                      onClick={() => otherNode && setSelectedNode(otherNode)}
                      className="w-full text-left rounded-lg bg-[#040905] border border-emerald-950/70 hover:border-emerald-500/40 p-2.5 space-y-1"
                    >
                      <div className="text-[10px] font-mono text-emerald-300">
                        {e.relationshipType}
                      </div>
                      <div className="font-medium text-white">
                        {otherNode?.label || otherId}
                      </div>
                      {e.evidence && <div className="text-[11px] text-slate-400">{e.evidence}</div>}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      <DocumentPreviewModal documentId={previewDocId} onClose={() => setPreviewDocId(null)} />
    </div>
  );
}

