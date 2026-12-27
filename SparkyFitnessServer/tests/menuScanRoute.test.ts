import { vi, beforeEach, describe, expect, it } from 'vitest';
// @ts-expect-error TS(7016): supertest has no types
import request from 'supertest';
import express from 'express';
import foodCrudRoutes from '../routes/foodCrudRoutes.js';
import menuScanService from '../services/menuScanService.js';
import checkPermissionMiddleware from '../middleware/checkPermissionMiddleware.js';

vi.mock('../services/menuScanService.js', () => ({
  default: { scanMenu: vi.fn() },
}));

vi.mock('../services/labelScanService.js', () => ({
  default: { extractNutritionFromLabel: vi.fn() },
}));

vi.mock('../services/foodService.js', () => ({
  default: { lookupBarcode: vi.fn() },
}));

vi.mock('../utils/adminCheck.js', () => ({
  resolveIsAdmin: vi.fn(async () => false),
}));

let authenticateBehavior: 'success' | 'reject' = 'success';

vi.mock('../middleware/authMiddleware.js', () => ({
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  authenticate: vi.fn((req: any, res: any, next: any) => {
    if (authenticateBehavior === 'reject') {
      return res.status(401).json({ error: 'Unauthorized' });
    }
    req.userId = 'user-123';
    req.authenticatedUserId = 'user-123';
    next();
  }),
}));

vi.mock('../middleware/checkPermissionMiddleware.js', () => ({
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  default: vi.fn(() => (req: any, res: any, next: any) => next()),
}));

vi.mock('../config/logging.js', () => ({ log: vi.fn() }));

const app = express();
app.use(express.json({ limit: '50mb' }));
app.use('/food-crud', foodCrudRoutes);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
app.use((err: any, req: any, res: any, _next: any) => {
  res.status(500).json({ error: err.message });
});

const image = { image: 'abc', mime_type: 'image/jpeg' };
const post = (body: object) =>
  request(app).post('/food-crud/scan-menu').send(body);

// Collected when the routes are registered, before any mock reset.
const permissions = vi
  .mocked(checkPermissionMiddleware)
  .mock.calls.map(([type]) => type);

describe('POST /food-crud/scan-menu', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authenticateBehavior = 'success';
    vi.mocked(menuScanService.scanMenu).mockResolvedValue({
      success: true,
      menu: {
        dishes: [],
        bestFit: [],
        ranking: 'no_goals',
        dishesOmitted: false,
      },
    });
  });

  it('uses the same diary permission as food photos', () => {
    expect(permissions).toContain('diary');
  });

  it('passes the photos and date to the service', async () => {
    const res = await post({ images: [image], date: '2026-12-27' });
    expect(res.status).toBe(200);
    expect(menuScanService.scanMenu).toHaveBeenCalledWith(
      expect.objectContaining({
        images: [{ base64: 'abc', mimeType: 'image/jpeg' }],
        date: '2026-12-27',
        userId: 'user-123',
        actorUserId: 'user-123',
      })
    );
  });

  it.each([
    ['no photos', { date: '2026-12-27' }, 'INVALID_REQUEST'],
    ['no date', { images: [image] }, 'INVALID_REQUEST'],
    [
      'too many photos',
      { images: Array(7).fill(image), date: '2026-12-27' },
      'INVALID_REQUEST',
    ],
    [
      'an unsupported type',
      { images: [{ image: 'a', mime_type: 'image/gif' }], date: '2026-12-27' },
      'UNSUPPORTED_MIME_TYPE',
    ],
    [
      'an oversized photo',
      {
        images: [
          { image: 'a'.repeat(8 * 1024 * 1024 + 1), mime_type: 'image/png' },
        ],
        date: '2026-12-27',
      },
      'IMAGE_TOO_LARGE',
    ],
  ])('rejects %s', async (_label, body, code) => {
    const res = await post(body);
    expect(res.status).toBe(400);
    expect(res.body.code).toBe(code);
    expect(menuScanService.scanMenu).not.toHaveBeenCalled();
  });

  it.each([
    ['NO_AI_CONFIGURED', 422],
    ['PARSE_ERROR', 422],
    ['PRIVATE_NETWORK_FORBIDDEN', 403],
    ['UPSTREAM_ERROR', 502],
    ['TIMEOUT', 504],
  ] as const)('answers %s with %i', async (code, status) => {
    vi.mocked(menuScanService.scanMenu).mockResolvedValue({
      success: false,
      code,
      error: 'x',
    });
    const res = await post({ images: [image], date: '2026-12-27' });
    expect(res.status).toBe(status);
    expect(res.body.code).toBe(code);
  });
});
