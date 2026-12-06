import { Router, Request, Response, NextFunction } from 'express';
import { queryOrg } from '../../database/pool.js';
import { requireAuth, requireOrganization } from '../../middleware/auth.middleware.js';

const router = Router();
router.use(requireAuth, requireOrganization);

router.get('/', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = req.auth!.activeOrganizationId!;
    const userId = req.auth!.userId;
    const rows = await queryOrg(
      orgId,
      `SELECT id, type, title, message, link, is_read, metadata, created_at
       FROM notifications
       WHERE organization_id = $1 AND user_id = $2
       ORDER BY created_at DESC
       LIMIT 50`,
      [orgId, userId]
    );
    const unreadCount = rows.rows.filter((n) => !n.is_read).length;
    res.status(200).json({
      success: true,
      data: { notifications: rows.rows, unreadCount },
    });
  } catch (err) {
    next(err);
  }
});

router.patch('/:id/read', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = req.auth!.activeOrganizationId!;
    await queryOrg(
      orgId,
      `UPDATE notifications SET is_read = TRUE
       WHERE id = $1 AND organization_id = $2 AND user_id = $3`,
      [String(req.params.id), orgId, req.auth!.userId]
    );
    res.status(200).json({ success: true, data: { read: true } });
  } catch (err) {
    next(err);
  }
});

router.post('/read-all', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const orgId = req.auth!.activeOrganizationId!;
    await queryOrg(
      orgId,
      `UPDATE notifications SET is_read = TRUE
       WHERE organization_id = $1 AND user_id = $2 AND is_read = FALSE`,
      [orgId, req.auth!.userId]
    );
    res.status(200).json({ success: true, data: { readAll: true } });
  } catch (err) {
    next(err);
  }
});

export default router;

