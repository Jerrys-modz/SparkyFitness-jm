import express from 'express';
// @ts-expect-error TS(7016): This package does not include supertest types.
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import reportRoutes from '../routes/v2/reportRoutes.js';
import healthAgeService from '../services/healthAgeService.js';

const session = vi.hoisted(() => ({ userId: 'owner' }));

vi.mock('../services/healthAgeService.js', () => ({
  default: { getHealthAge: vi.fn() },
}));
vi.mock('../middleware/onBehalfOfMiddleware.js', () => ({
  default: (
    req: express.Request,
    _res: express.Response,
    next: express.NextFunction
  ) => {
    req.userId = session.userId;
    req.originalUserId = 'owner';
    next();
  },
}));
vi.mock('../middleware/checkPermissionMiddleware.js', () => ({
  default:
    () =>
    (
      _req: express.Request,
      _res: express.Response,
      next: express.NextFunction
    ) =>
      next(),
}));

const app = express();
app.use('/reports', reportRoutes);

describe('GET /reports/health-age', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    session.userId = 'owner';
    vi.mocked(healthAgeService.getHealthAge).mockResolvedValue(
      {} as Awaited<ReturnType<typeof healthAgeService.getHealthAge>>
    );
  });

  it('asks for 12 weeks unless told otherwise', async () => {
    await request(app).get('/reports/health-age').expect(200);
    expect(healthAgeService.getHealthAge).toHaveBeenCalledWith('owner', 12);
  });

  it('refuses someone acting for the owner', async () => {
    session.userId = 'someone-else';
    await request(app).get('/reports/health-age').expect(403);
    expect(healthAgeService.getHealthAge).not.toHaveBeenCalled();
  });

  it('refuses a bad number of weeks', async () => {
    await request(app).get('/reports/health-age?weeks=53').expect(400);
  });
});
