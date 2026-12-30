import { fetchRespirationReadings } from '../../src/services/api/healthSamplesApi';
import { apiFetch } from '../../src/services/api/apiClient';

jest.mock('../../src/services/api/apiClient', () => ({ apiFetch: jest.fn() }));
const mockFetch = apiFetch as jest.Mock;

const row = (entry_date: string, values: number[]) => ({
  metric: 'respiration',
  entry_date,
  samples: values.map((brpm, i) => ({
    t: `${entry_date}T0${i}:00:00Z`,
    brpm,
  })),
});

describe('fetchRespirationReadings', () => {
  it('takes the newest day that can draw a line', async () => {
    mockFetch.mockResolvedValue({
      data: [
        row('2026-05-01', [14, 15]),
        row('2026-05-02', [13, 14, 15]),
        row('2026-05-02', [12, 13]),
        row('2026-05-03', [16]),
      ],
    });
    const readings = await fetchRespirationReadings('2026-05-03');
    expect(readings?.day).toBe('2026-05-02');
    expect(readings?.points.map((point) => point.value)).toEqual([13, 14, 15]);
  });

  it('is null without readings', async () => {
    mockFetch.mockResolvedValue({ data: [] });
    expect(await fetchRespirationReadings('2026-05-03')).toBeNull();
  });
});
