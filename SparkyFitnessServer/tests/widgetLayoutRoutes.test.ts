import { beforeEach, describe, expect, it, vi } from 'vitest';
// @ts-expect-error TS7016 supertest typing
import request from 'supertest';
import express from 'express';
import { authenticate } from '../middleware/authMiddleware.js';
import errorHandler from '../middleware/errorHandler.js';
import {
  listWidgetLayouts,
  syncWidgetLayouts,
} from '../models/widgetLayoutRepository.js';
import widgetLayoutRoutes from '../routes/v2/widgetLayoutRoutes.js';

vi.mock('../models/widgetLayoutRepository.js', () => ({
  listWidgetLayouts: vi.fn(async () => ({ layouts: [], deleted: [] })),
  syncWidgetLayouts: vi.fn(async () => ({ layouts: [], deleted: [] })),
}));
vi.mock('../middleware/authMiddleware.js', () => ({
  authenticate: vi.fn(
    (
      req: express.Request,
      _res: express.Response,
      next: express.NextFunction
    ) => {
      req.userId = 'me';
      req.authenticatedUserId = 'me';
      next();
    }
  ),
}));
vi.mock('../middleware/onBehalfOfMiddleware.js', () => ({
  default: (_req: unknown, _res: unknown, next: () => void) => next(),
}));

function appFor(actingAs?: string) {
  const app = express();
  app.use(express.json());
  if (actingAs) {
    app.use((req, _res, next) => {
      req.originalUserId = actingAs;
      next();
    });
  }
  app.use('/api/v2/widget-layouts', widgetLayoutRoutes);
  app.use(errorHandler);
  return app;
}
const sync = (app: express.Express, body: object) =>
  request(app).post('/api/v2/widget-layouts/sync').send(body);

beforeEach(() => vi.clearAllMocks());

describe('/api/v2/widget-layouts', () => {
  it('says whose widgets it answers with', async () => {
    const res = await request(appFor()).get('/api/v2/widget-layouts');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ accountId: 'me', layouts: [], deleted: [] });
  });

  it('refuses changes read for another account', async () => {
    const res = await sync(appFor(), {
      accountId: 'someone-else',
      layouts: [],
      deleted: [],
    });
    expect(res.status).toBe(409);
    expect(syncWidgetLayouts).not.toHaveBeenCalled();
  });

  it('refuses a body that is not a set of changes', async () => {
    const res = await sync(appFor(), { accountId: 'me', layouts: 'all' });
    expect(res.status).toBe(400);
    expect(syncWidgetLayouts).not.toHaveBeenCalled();
  });

  it('is only for the own account', async () => {
    const app = appFor('delegate');
    expect((await request(app).get('/api/v2/widget-layouts')).status).toBe(403);
    expect(
      (await sync(app, { accountId: 'me', layouts: [], deleted: [] })).status
    ).toBe(403);
    expect(listWidgetLayouts).not.toHaveBeenCalled();
    expect(syncWidgetLayouts).not.toHaveBeenCalled();
  });

  // Last: it uses up the address's budget for the minute.
  it('stops an address over the limit before signing it in', async () => {
    const app = appFor();
    let status = 200;
    for (let i = 0; i < 301 && status === 200; i++) {
      status = (await request(app).get('/api/v2/widget-layouts')).status;
    }
    expect(status).toBe(429);

    vi.mocked(authenticate).mockClear();
    expect((await request(app).get('/api/v2/widget-layouts')).status).toBe(429);
    expect(authenticate).not.toHaveBeenCalled();
  });
});
