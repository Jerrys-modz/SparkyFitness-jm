import express from 'express';
import { makeIpRateLimit } from '../../middleware/ipRateLimit.js';
import { readFeed } from '../../services/calendarFeedService.js';

/**
 * The calendar file behind a person's private link. Calendar services cannot
 * sign in, so the secret in the address is the only key.
 */
const router = express.Router();
router.use(makeIpRateLimit('calendar-feed', 60, 60 * 1000));

/**
 * @swagger
 * /v2/calendar-feed/{secret}.ics:
 *   get:
 *     summary: Planned workouts as an iCalendar file, for whoever holds the link
 *     tags: [Fitness & Workouts]
 *     security: []
 *     parameters:
 *       - in: path
 *         name: secret
 *         required: true
 *         schema: {type: string}
 *     responses:
 *       200:
 *         description: The calendar file
 *         content:
 *           text/calendar:
 *             schema: {type: string}
 *       404:
 *         description: A wrong, replaced or removed link, or a disabled account
 *       429:
 *         description: Too many requests
 */
router.get('/:file', async (req, res) => {
  const [, secret] = /^(.+)\.ics$/.exec(String(req.params.file)) ?? [];
  const file = secret ? await readFeed(secret, req.get('user-agent')) : null;
  res.set({
    'Referrer-Policy': 'no-referrer',
    'X-Robots-Tag': 'noindex, nofollow',
  });
  if (file === null) {
    return res.status(404).json({ error: 'Not found' });
  }
  res.set('Content-Disposition', 'inline; filename="sparkyfitness.ics"');
  res.type('text/calendar; charset=utf-8').send(file);
});

export default router;
