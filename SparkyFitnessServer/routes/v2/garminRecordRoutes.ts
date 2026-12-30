import express from 'express';
import { z } from 'zod';
import { garminRecordsQuerySchema } from '@workspace/shared';
import garminConnectService from '../../integrations/garminconnect/garminConnectService.js';
import { createRequireSelfActor } from '../../middleware/requireSelfMiddleware.js';
import {
  countGarminRecords,
  findGarminActivityId,
  getGarminEcg,
  listGarminRecords,
} from '../../models/garminRecordRepository.js';

/**
 * Records synced from Garmin Connect. Owner-only (they hold ECG recordings and
 * lifestyle answers) and read-only: only the sync writes them.
 */
const router = express.Router();

router.use(
  createRequireSelfActor({
    action: 'to read Garmin records',
    message:
      'Forbidden: Garmin records are only available for your own account.',
  })
);

const idSchema = z.uuid();

/**
 * @swagger
 * /v2/garmin-records:
 *   get:
 *     summary: List Garmin records
 *     description: >
 *       Personal records, badges, cycling power, one-rep maxes, ECGs and Health
 *       Snapshots whatever their date, and the day-by-day kinds within the
 *       range. Owner only.
 *     tags: [External Integrations]
 *     parameters:
 *       - in: query
 *         name: start
 *         required: true
 *         schema: { type: string, format: date }
 *       - in: query
 *         name: end
 *         required: true
 *         schema: { type: string, format: date }
 *     responses:
 *       200:
 *         description: "{ records }"
 *       400:
 *         description: Invalid range.
 */
router.get('/', async (req, res, next) => {
  try {
    const parsed = garminRecordsQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      return res
        .status(400)
        .json({ error: 'Invalid range', details: parsed.error.format() });
    }
    res.json({
      records: await listGarminRecords(
        req.userId,
        parsed.data,
        req.authenticatedUserId
      ),
    });
  } catch (error) {
    next(error);
  }
});

/**
 * @swagger
 * /v2/garmin-records/summary:
 *   get:
 *     summary: How many Garmin records are stored
 *     description: Tells the apps whether there is anything to open. Owner only.
 *     tags: [External Integrations]
 *     responses:
 *       200:
 *         description: "{ total }"
 */
router.get('/summary', async (req, res, next) => {
  try {
    res.json({
      total: await countGarminRecords(req.userId, req.authenticatedUserId),
    });
  } catch (error) {
    next(error);
  }
});

/**
 * @swagger
 * /v2/garmin-records/ecg/{id}:
 *   get:
 *     summary: One ECG recording with its trace
 *     tags: [External Integrations]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200:
 *         description: "{ record, trace }"
 *       404:
 *         description: No such recording, or its trace was not synced (code ECG_NOT_FOUND).
 */
router.get('/ecg/:id', async (req, res, next) => {
  try {
    const id = idSchema.safeParse(req.params.id);
    const ecg = id.success
      ? await getGarminEcg(req.userId, id.data, req.authenticatedUserId)
      : null;
    if (!ecg) {
      return res
        .status(404)
        .json({ error: 'ECG not found.', code: 'ECG_NOT_FOUND' });
    }
    res.json(ecg);
  } catch (error) {
    next(error);
  }
});

/**
 * @swagger
 * /v2/garmin-records/activity-file/{workoutId}:
 *   get:
 *     summary: Download a synced workout's original file from Garmin
 *     description: >
 *       Fetched from Garmin when asked for and not stored: the ZIP Garmin
 *       keeps, usually with a FIT file in it. Owner only.
 *     tags: [External Integrations]
 *     parameters:
 *       - in: path
 *         name: workoutId
 *         required: true
 *         description: The exercise entry or workout session in the diary.
 *         schema: { type: string, format: uuid }
 *     responses:
 *       200:
 *         description: The ZIP file.
 *       404:
 *         description: Not a workout from Garmin, or Garmin has no file (code GARMIN_FILE_NOT_FOUND).
 */
router.get('/activity-file/:workoutId', async (req, res, next) => {
  try {
    const id = idSchema.safeParse(req.params.workoutId);
    const activityId = id.success
      ? await findGarminActivityId(req.userId, id.data, req.authenticatedUserId)
      : null;
    const file = activityId
      ? await garminConnectService.fetchGarminActivityFile(
          req.userId,
          activityId
        )
      : null;
    if (!file) {
      return res.status(404).json({
        error: 'Garmin has no original file for this workout.',
        code: 'GARMIN_FILE_NOT_FOUND',
      });
    }
    res
      .type('application/zip')
      .set(
        'Content-Disposition',
        `attachment; filename="garmin-${activityId}.zip"`
      )
      .send(file);
  } catch (error) {
    next(error);
  }
});

export default router;
