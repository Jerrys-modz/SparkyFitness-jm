import { ApiError } from '../../src/services/api/errors';

interface Request {
  endpoint: string;
  method?: string;
  body?: unknown;
}

type Row = Record<string, unknown> & { id: string };

/** What the phone made of a request: gone, or taken with the answer lost. */
export type Link = 'online' | 'offline' | 'answer lost';

const offline = (): Error => new TypeError('Network request failed');

/**
 * A small stand-in for the server's daily tracking routes, with the rules the
 * uploads rely on: a create under an id it has answers that entry, a fast with
 * a known `client_id` is not started twice.
 */
export class DailyTrackingServer {
  link: Link = 'online';
  requests: string[] = [];
  checkIns = new Map<string, Record<string, unknown>>();
  custom: Row[] = [];
  moods: Row[] = [];
  doses: Row[] = [];
  fasts: Row[] = [];
  ticks = new Map<string, boolean>();
  medications: Row[] = [];
  categories: Row[] = [];
  /** Endpoints answered with this status instead. */
  refuse = new Map<string, number>();

  answer = async (request: Request): Promise<unknown> => {
    const method = request.method ?? 'GET';
    if (this.link === 'offline') throw offline();
    this.requests.push(`${method} ${request.endpoint}`);
    for (const [start, status] of this.refuse) {
      if (`${method} ${request.endpoint}`.startsWith(start)) {
        throw new ApiError('refused', status);
      }
    }
    const answer = structuredClone(this.route(method, request));
    if (this.link === 'answer lost') throw offline();
    return answer;
  };

  private route(method: string, { endpoint, body }: Request): unknown {
    const url = new URL(endpoint, 'https://one');
    const path = url.pathname;
    const input = (body ?? {}) as Record<string, unknown>;
    const last = decodeURIComponent(path.split('/').at(-1) ?? '');
    const query = (name: string): string => url.searchParams.get(name) ?? '';

    if (path === '/api/identity/user') return { id: 'u1' };

    if (path === '/api/measurements/check-in') {
      const day = String(input.entry_date);
      const row = { ...this.checkIns.get(day), ...input };
      this.checkIns.set(day, row);
      return row;
    }
    if (path.startsWith('/api/measurements/check-in-measurements-range/')) {
      const row = this.checkIns.get(last);
      return row ? [row] : [];
    }

    if (path === '/api/measurements/custom-categories') return this.categories;
    if (path.startsWith('/api/measurements/custom-entries')) {
      if (method === 'POST') {
        const known = this.custom.find(
          (row) =>
            row.category_id === input.category_id &&
            row.entry_date === input.entry_date
        );
        if (known) return Object.assign(known, input);
        const row = { id: `c${this.custom.length + 1}`, ...input };
        this.custom.push(row);
        return row;
      }
      if (method === 'DELETE') return this.remove(this.custom, last);
      return this.custom.filter((row) => row.entry_date === last);
    }

    if (path.startsWith('/api/measurements/routines/')) {
      const routineId = path.split('/').at(-2);
      this.ticks.set(`${routineId}|${input.date}`, input.done === true);
      return { id: routineId, ...input, routine: null };
    }
    if (path === '/api/measurements/routines') {
      const date = query('date');
      const done = this.ticks.get(`r1|${date}`) ?? null;
      return {
        date,
        routines: [
          {
            id: 'r1',
            name: 'Stretch',
            display_name: null,
            routine_group: null,
            notes: null,
            schedule_type: null,
            schedule_days_of_week: null,
            schedule_interval_days: null,
            schedule_start_date: null,
            reminder_times: null,
            due: true,
            done,
            streak: done ? 1 : 0,
          },
        ],
      };
    }

    if (path.startsWith('/api/mood/date/')) {
      return this.moods.filter((row) => row.entry_date === last);
    }
    if (path === '/api/mood' && method === 'GET') {
      return this.moods.filter(
        (row) =>
          String(row.entry_date) >= query('startDate') &&
          String(row.entry_date) <= query('endDate')
      );
    }
    if (path.startsWith('/api/mood')) {
      return this.entry(this.moods, method, last, input);
    }

    if (path === '/api/v2/medications') return this.medications;
    if (path === '/api/v2/medications/entries' && method === 'GET') {
      return this.doses.filter(
        (row) =>
          String(row.entry_date) >= query('fromDate') &&
          String(row.entry_date) <= query('toDate')
      );
    }
    if (path.startsWith('/api/v2/medications/entries')) {
      return this.entry(this.doses, method, last, input);
    }

    if (path === '/api/fasting/current') {
      return this.fasts.find((fast) => fast.status === 'ACTIVE') ?? null;
    }
    if (path === '/api/fasting/start') {
      const known = this.fasts.find(
        (fast) => fast.client_id === input.client_id
      );
      if (known) return known;
      const fast = {
        id: `f${this.fasts.length + 1}`,
        status: 'ACTIVE',
        ...input,
      };
      this.fasts.push(fast);
      return fast;
    }
    if (path === '/api/fasting/end') {
      const fast = this.fasts.find((row) => row.id === input.id);
      if (!fast) throw new ApiError('not found', 404);
      return Object.assign(fast, input, { status: 'COMPLETED' });
    }
    throw new ApiError(`unexpected ${method} ${endpoint}`, 418);
  }

  private entry(
    rows: Row[],
    method: string,
    id: string,
    input: Record<string, unknown>
  ): unknown {
    if (method === 'POST') {
      const known = rows.find((row) => row.id === input.id);
      if (known) return known;
      const row = { id: `new${rows.length + 1}`, ...input };
      rows.push(row);
      return row;
    }
    if (method === 'DELETE') return this.remove(rows, id);
    const row = rows.find((candidate) => candidate.id === id);
    if (!row) throw new ApiError('not found', 404);
    return Object.assign(row, input);
  }

  private remove(rows: Row[], id: string): unknown {
    const index = rows.findIndex((row) => row.id === id);
    if (index < 0) throw new ApiError('not found', 404);
    rows.splice(index, 1);
    return {};
  }
}
