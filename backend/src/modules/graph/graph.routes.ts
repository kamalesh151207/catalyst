import { Router, Request, Response, NextFunction } from 'express';
import { queryOrg } from '../../database/pool.js';
import { requireAuth, requireOrganization } from '../../middleware/auth.middleware.js';
import { AppError } from '../../utils/errors.js';

const router = Router();
router.use(requireAuth, requireOrganization);

interface GraphNode {
  id: string;
  type: 'employee' | 'project' | 'document' | 'decision' | 'event' | 'knowledge_unit' | 'solution';
  label: string;
  subtitle?: string;
  isSample?: boolean;
  metadata?: Record<string, unknown>;
}

interface GraphEdge {
  id: string;
  source: string;
  target: string;
  relationshipType: string;
  evidence?: string;
}

router.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = req.auth!.activeOrganizationId!;
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const nodeType = typeof req.query.nodeType === 'string' ? req.query.nodeType.trim() : '';
    const relType = typeof req.query.relationshipType === 'string' ? req.query.relationshipType.trim() : '';

    const [members, projects, docs, decisions, events, rels] = await Promise.all([
      queryOrg<{ user_id: string; full_name: string; role: string; department: string }>(
        orgId,
        `SELECT om.user_id, u.full_name, om.role, om.department
         FROM organization_members om JOIN users u ON u.id = om.user_id
         WHERE om.organization_id = $1 AND om.deleted_at IS NULL`,
        [orgId]
      ),
      queryOrg<{ id: string; name: string; code: string; status: string; is_sample: boolean }>(
        orgId,
        `SELECT id, name, code, status, is_sample FROM projects
         WHERE organization_id = $1 AND deleted_at IS NULL`,
        [orgId]
      ),
      queryOrg<{
        id: string;
        title: string;
        category: string;
        project_id: string | null;
        uploaded_by: string | null;
        is_sample: boolean;
      }>(
        orgId,
        `SELECT id, title, category, project_id, uploaded_by, is_sample FROM documents
         WHERE organization_id = $1 AND deleted_at IS NULL LIMIT 80`,
        [orgId]
      ),
      queryOrg<{
        id: string;
        title: string;
        status: string;
        project_id: string | null;
        document_id: string | null;
        owner_id: string | null;
        is_sample: boolean;
      }>(
        orgId,
        `SELECT id, title, status, project_id, document_id, owner_id, is_sample FROM decisions
         WHERE organization_id = $1 AND deleted_at IS NULL LIMIT 50`,
        [orgId]
      ),
      queryOrg<{
        id: string;
        title: string;
        event_type: string;
        project_id: string | null;
        document_id: string | null;
        is_sample: boolean;
      }>(
        orgId,
        `SELECT id, title, event_type, project_id, document_id, is_sample FROM events
         WHERE organization_id = $1 LIMIT 40`,
        [orgId]
      ),
      queryOrg<{
        id: string;
        source_type: string;
        source_id: string;
        source_label: string;
        target_type: string;
        target_id: string;
        target_label: string;
        relationship_type: string;
        evidence: string;
      }>(
        orgId,
        `SELECT id, source_type, source_id, source_label, target_type, target_id, target_label, relationship_type, evidence
         FROM relationships WHERE organization_id = $1 LIMIT 200`,
        [orgId]
      ),
    ]);

    const nodeMap = new Map<string, GraphNode>();
    const edges: GraphEdge[] = [];
    const edgeSet = new Set<string>();

    const addEdge = (
      id: string,
      source: string,
      target: string,
      relationshipType: string,
      evidence?: string
    ) => {
      if (relType && relationshipType !== relType) return;
      const key = `${source}->${target}:${relationshipType}`;
      if (edgeSet.has(key)) return;
      edgeSet.add(key);
      edges.push({ id, source, target, relationshipType, evidence });
    };

    for (const m of members.rows) {
      nodeMap.set(m.user_id, {
        id: m.user_id,
        type: 'employee',
        label: m.full_name,
        subtitle: `${m.role}${m.department ? ` · ${m.department}` : ''}`,
      });
    }

    for (const p of projects.rows) {
      nodeMap.set(p.id, {
        id: p.id,
        type: 'project',
        label: p.name,
        subtitle: `${p.code} (${p.status})`,
        isSample: p.is_sample,
      });
    }

    for (const d of docs.rows) {
      nodeMap.set(d.id, {
        id: d.id,
        type: d.category === 'technical_solution' ? 'solution' : 'document',
        label: d.title,
        subtitle: d.category,
        isSample: d.is_sample,
      });
      if (d.project_id && nodeMap.has(d.project_id)) {
        addEdge(`doc-proj-${d.id}`, d.id, d.project_id, 'related_to', 'Document in project');
      }
      if (d.uploaded_by && nodeMap.has(d.uploaded_by)) {
        addEdge(`doc-user-${d.id}`, d.id, d.uploaded_by, 'created_by', 'Uploaded by member');
      }
    }

    for (const dec of decisions.rows) {
      nodeMap.set(dec.id, {
        id: dec.id,
        type: 'decision',
        label: dec.title,
        subtitle: dec.status,
        isSample: dec.is_sample,
      });
      if (dec.project_id && nodeMap.has(dec.project_id)) {
        addEdge(`dec-proj-${dec.id}`, dec.id, dec.project_id, 'decided_in', 'Decision for project');
      }
      if (dec.document_id && nodeMap.has(dec.document_id)) {
        addEdge(`dec-doc-${dec.id}`, dec.id, dec.document_id, 'mentioned_in', 'Documented decision');
      }
      if (dec.owner_id && nodeMap.has(dec.owner_id)) {
        addEdge(`dec-own-${dec.id}`, dec.id, dec.owner_id, 'created_by', 'Decision owner');
      }
    }

    for (const ev of events.rows) {
      nodeMap.set(ev.id, {
        id: ev.id,
        type: 'event',
        label: ev.title,
        subtitle: ev.event_type,
        isSample: ev.is_sample,
      });
      if (ev.project_id && nodeMap.has(ev.project_id)) {
        addEdge(`ev-proj-${ev.id}`, ev.id, ev.project_id, 'connected_to', 'Project event');
      }
      if (ev.document_id && nodeMap.has(ev.document_id)) {
        addEdge(`ev-doc-${ev.id}`, ev.id, ev.document_id, 'mentioned_in', 'Recorded in document');
      }
    }

    for (const r of rels.rows) {
      if (!nodeMap.has(r.source_id)) {
        nodeMap.set(r.source_id, {
          id: r.source_id,
          type: (r.source_type as GraphNode['type']) || 'knowledge_unit',
          label: r.source_label,
        });
      }
      if (!nodeMap.has(r.target_id)) {
        nodeMap.set(r.target_id, {
          id: r.target_id,
          type: (r.target_type as GraphNode['type']) || 'knowledge_unit',
          label: r.target_label,
        });
      }
      addEdge(r.id, r.source_id, r.target_id, r.relationship_type, r.evidence);
    }

    let nodes = Array.from(nodeMap.values());
    if (nodeType) {
      nodes = nodes.filter((n) => n.type === nodeType);
    }
    if (search) {
      nodes = nodes.filter(
        (n) =>
          n.label.toLowerCase().includes(search) ||
          (n.subtitle || '').toLowerCase().includes(search)
      );
    }

    const visibleIds = new Set(nodes.map((n) => n.id));
    const filteredEdges = edges.filter(
      (e) => visibleIds.has(e.source) && visibleIds.has(e.target)
    );

    res.status(200).json({
      success: true,
      data: {
        nodes,
        edges: filteredEdges,
        summary: {
          nodeCount: nodes.length,
          edgeCount: filteredEdges.length,
        },
      },
    });
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = req.auth!.activeOrganizationId!;
    const nodeId = String(req.params.id);

    const [doc, proj, dec, rels] = await Promise.all([
      queryOrg(orgId, `SELECT * FROM documents WHERE id = $1 AND organization_id = $2`, [nodeId, orgId]),
      queryOrg(orgId, `SELECT * FROM projects WHERE id = $1 AND organization_id = $2`, [nodeId, orgId]),
      queryOrg(orgId, `SELECT * FROM decisions WHERE id = $1 AND organization_id = $2`, [nodeId, orgId]),
      queryOrg(
        orgId,
        `SELECT * FROM relationships WHERE organization_id = $1 AND (source_id = $2 OR target_id = $2)`,
        [orgId, nodeId]
      ),
    ]);

    const record = doc.rows[0] || proj.rows[0] || dec.rows[0];
    if (!record && rels.rows.length === 0) {
      throw new AppError(404, 'NODE_NOT_FOUND', 'Knowledge graph node not found.');
    }

    res.status(200).json({
      success: true,
      data: {
        record: record || null,
        connections: rels.rows,
      },
    });
  } catch (err) {
    next(err);
  }
});

export default router;

