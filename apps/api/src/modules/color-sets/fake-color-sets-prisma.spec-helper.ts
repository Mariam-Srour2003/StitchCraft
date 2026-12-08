/**
 * A tiny in-memory stand-in for the parts of PrismaService the colour-set
 * code uses, so service and HTTP tests run without a database.
 */
export interface FakeColorSetRow {
  id: string;
  userId: string;
  name: string;
  craftHint: string | null;
  colors: unknown;
  createdAt: Date;
  updatedAt: Date;
}

export interface FakePatternRow {
  id: string;
  name: string;
  type: string;
  palette: unknown;
  project: { userId: string };
}

export function fakeColorSetsPrisma(patterns: FakePatternRow[] = []) {
  const rows = new Map<string, FakeColorSetRow>();
  let next = 1;
  const id = () => `00000000-0000-4000-8000-${String(next++).padStart(12, '0')}`;
  return {
    rows,
    colorSet: {
      findMany: jest.fn(async ({ where }: { where: { userId: string } }) =>
        [...rows.values()].filter((r) => r.userId === where.userId),
      ),
      findUnique: jest.fn(
        async ({ where }: { where: { id: string } }) => rows.get(where.id) ?? null,
      ),
      create: jest.fn(
        async ({ data }: { data: Omit<FakeColorSetRow, 'id' | 'createdAt' | 'updatedAt'> }) => {
          const now = new Date('2026-12-07T10:00:00Z');
          const row = { ...data, id: id(), createdAt: now, updatedAt: now };
          rows.set(row.id, row);
          return row;
        },
      ),
      update: jest.fn(
        async ({ where, data }: { where: { id: string }; data: Partial<FakeColorSetRow> }) => {
          const row = {
            ...rows.get(where.id)!,
            ...data,
            updatedAt: new Date('2026-12-07T11:00:00Z'),
          };
          rows.set(where.id, row);
          return row;
        },
      ),
      delete: jest.fn(async ({ where }: { where: { id: string } }) => {
        const row = rows.get(where.id);
        rows.delete(where.id);
        return row;
      }),
    },
    pattern: {
      findUnique: jest.fn(
        async ({ where }: { where: { id: string } }) =>
          patterns.find((p) => p.id === where.id) ?? null,
      ),
    },
  };
}
