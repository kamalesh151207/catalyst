import { query } from '../database/pool.js';

export async function logActivity(params: {
  organizationId: string;
  userId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  summary: string;
  metadata?: Record<string, unknown>;
  ipAddress?: string;
}): Promise<void> {
  try {
    await query(
      `INSERT INTO activities (organization_id, user_id, action, entity_type, entity_id, summary, metadata, ip_address)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)`,
      [
        params.organizationId,
        params.userId ?? null,
        params.action,
        params.entityType,
        params.entityId ?? null,
        params.summary,
        JSON.stringify(params.metadata ?? {}),
        params.ipAddress ?? '',
      ]
    );
  } catch (err) {
    console.error('[Audit] Failed to record activity:', err instanceof Error ? err.message : err);
  }
}

export async function createNotification(params: {
  organizationId: string;
  userId: string;
  type: string;
  title: string;
  message: string;
  link?: string;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  try {
    await query(
      `INSERT INTO notifications (organization_id, user_id, type, title, message, link, metadata)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
      [
        params.organizationId,
        params.userId,
        params.type,
        params.title,
        params.message,
        params.link ?? null,
        JSON.stringify(params.metadata ?? {}),
      ]
    );
  } catch (err) {
    console.error('[Notify] Failed to create notification:', err instanceof Error ? err.message : err);
  }
}

