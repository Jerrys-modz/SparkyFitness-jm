import express from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import {
  syncWidgetLayoutsBodySchema,
  type WidgetLayoutsResponse,
} from '@workspace/shared';
import { authenticate } from '../../middleware/authMiddleware.js';
import onBehalfOfMiddleware from '../../middleware/onBehalfOfMiddleware.js';
import { createRequireSelfActor } from '../../middleware/requireSelfMiddleware.js';
import {
  listWidgetLayouts,
  syncWidgetLayouts,
} from '../../models/widgetLayoutRepository.js';
import { getClientIp } from '../../utils/clientIp.js';

const router = express.Router();

// Before authentication, so the sign-in lookups are limited too.
router.use(
  rateLimit({
    windowMs: 60_000,
    limit: 300,
    standardHeaders: false,
    legacyHeaders: false,
    keyGenerator: (req) => ipKeyGenerator(getClientIp(req)),
  })
);
router.use(authenticate);
router.use(onBehalfOfMiddleware);
router.use(
  createRequireSelfActor({
    action: 'a widget request',
    message: 'Forbidden: widgets are only available for your own account.',
  })
);

/**
 * @swagger
 * /v2/widget-layouts:
 *   get:
 *     summary: The custom widgets saved on the account
 *     tags: [Wellness & Metrics]
 *     security:
 *       - cookieAuth: []
 *     responses:
 *       200:
 *         description: "{ accountId, layouts: [...], deleted: [{ id, deletedAt }] }"
 *       403:
 *         description: Not the owner of these widgets
 */
router.get('/', async (req, res, next) => {
  try {
    const stored = await listWidgetLayouts(
      req.userId,
      req.authenticatedUserId || req.userId
    );
    const body: WidgetLayoutsResponse = { accountId: req.userId, ...stored };
    res.json(body);
  } catch (error) {
    next(error);
  }
});

/**
 * @swagger
 * /v2/widget-layouts/sync:
 *   post:
 *     summary: Send a phone's widget changes and get every widget back
 *     description: >
 *       The newest change to each widget wins (`updatedAt` against the stored time). A
 *       layout the server cannot read, or one over the limit of 20, is left out of the
 *       answer and stays on the phone.
 *     tags: [Wellness & Metrics]
 *     security:
 *       - cookieAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [accountId, layouts, deleted]
 *             properties:
 *               accountId: {type: string, description: From the GET answer}
 *               layouts:
 *                 type: array
 *                 maxItems: 20
 *                 items: {type: object, description: Shared widgetLayoutSchema}
 *               deleted:
 *                 type: array
 *                 items:
 *                   type: object
 *                   properties:
 *                     id: {type: string}
 *                     deletedAt: {type: integer, description: Epoch ms}
 *     responses:
 *       200:
 *         description: The same shape as the GET
 *       400:
 *         description: Invalid body
 *       403:
 *         description: Not the owner of these widgets
 *       409:
 *         description: The changes were read for another account
 */
router.post('/sync', async (req, res, next) => {
  try {
    const parsed = syncWidgetLayoutsBodySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Invalid request body',
        details: parsed.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      });
    }
    if (parsed.data.accountId !== req.userId) {
      return res.status(409).json({
        error: 'These widgets belong to another account',
        code: 'WIDGET_ACCOUNT_CHANGED',
      });
    }
    const stored = await syncWidgetLayouts(
      req.userId,
      parsed.data,
      req.authenticatedUserId || req.userId
    );
    const body: WidgetLayoutsResponse = { accountId: req.userId, ...stored };
    res.json(body);
  } catch (error) {
    next(error);
  }
});

export default router;
