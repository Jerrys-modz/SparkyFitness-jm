import express from 'express';
import {
  createCalendarFeedBodySchema,
  updateCalendarFeedBodySchema,
} from '@workspace/shared';
import { authenticate } from '../../middleware/authMiddleware.js';
import { demoGuard } from '../../middleware/demoGuardMiddleware.js';
import { makeIpRateLimit } from '../../middleware/ipRateLimit.js';
import onBehalfOfMiddleware from '../../middleware/onBehalfOfMiddleware.js';
import { createRequireSelfActor } from '../../middleware/requireSelfMiddleware.js';
import {
  changeFeed,
  createFeed,
  getFeedSettings,
  removeFeed,
} from '../../services/calendarFeedService.js';

const router = express.Router();
router.use(makeIpRateLimit('calendar-feed-settings', 120, 60 * 1000));
// codeql[js/missing-rate-limiting] makeIpRateLimit above is this repo's
// DB-backed per-IP rate limiter; CodeQL only recognizes express-rate-limit.
router.use(authenticate);
router.use(onBehalfOfMiddleware);
router.use(
  createRequireSelfActor({
    action: 'a calendar link request',
    message:
      'Forbidden: the calendar link is only available for your own account.',
  })
);

/**
 * @swagger
 * /v2/calendar-feed-settings:
 *   get:
 *     summary: Your calendar link's settings (never the link itself)
 *     tags: [Fitness & Workouts]
 *     security:
 *       - cookieAuth: []
 *       - apiKeyAuth: []
 *     responses:
 *       200:
 *         description: The settings; feed is null when there is no link
 *       403:
 *         description: Not the owner
 */
router.get('/', async (req, res) => {
  res.json(await getFeedSettings(req.userId));
});

/**
 * @swagger
 * /v2/calendar-feed-settings:
 *   post:
 *     summary: Create your calendar link, or replace it and stop the old one
 *     description: The response is the only time the link is sent.
 *     tags: [Fitness & Workouts]
 *     security:
 *       - cookieAuth: []
 *       - apiKeyAuth: []
 *     requestBody:
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               include: {type: string, enum: [both, runs, lifts]}
 *               hide_details: {type: boolean}
 *     responses:
 *       201:
 *         description: The settings and the link
 *       400:
 *         description: Invalid body
 *       403:
 *         description: Not the owner, a read-only API key or the demo account
 */
router.post('/', demoGuard, async (req, res) => {
  const parsed = createCalendarFeedBodySchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid calendar link settings.' });
  }
  res.status(201).json(await createFeed(req.userId, parsed.data));
});

/**
 * @swagger
 * /v2/calendar-feed-settings:
 *   patch:
 *     summary: Change what your calendar link shows, keeping the link
 *     tags: [Fitness & Workouts]
 *     security:
 *       - cookieAuth: []
 *       - apiKeyAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               include: {type: string, enum: [both, runs, lifts]}
 *               hide_details: {type: boolean}
 *     responses:
 *       200:
 *         description: The settings
 *       400:
 *         description: Invalid body
 *       404:
 *         description: There is no link
 */
router.patch('/', demoGuard, async (req, res) => {
  const parsed = updateCalendarFeedBodySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid calendar link settings.' });
  }
  const settings = await changeFeed(req.userId, parsed.data);
  if (!settings) {
    return res.status(404).json({ error: 'You have no calendar link.' });
  }
  res.json(settings);
});

/**
 * @swagger
 * /v2/calendar-feed-settings:
 *   delete:
 *     summary: Remove your calendar link; it stops working at once
 *     tags: [Fitness & Workouts]
 *     security:
 *       - cookieAuth: []
 *       - apiKeyAuth: []
 *     responses:
 *       200:
 *         description: The settings, now with no link
 */
router.delete('/', demoGuard, async (req, res) => {
  res.json(await removeFeed(req.userId));
});

export default router;
