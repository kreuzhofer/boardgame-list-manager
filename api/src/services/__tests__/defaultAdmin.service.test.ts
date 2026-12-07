import bcrypt from 'bcryptjs';
import type { PrismaClient } from '@prisma/client';
import { ensureDefaultAdmin, InsecureDefaultAdminError } from '../defaultAdmin.service';

// The shared dev database always has an admin, and removing it for a test
// is not an option. So the "no admin yet" cases run against a fake table.
interface AccountRow {
  id: string;
  email: string;
  role: string;
  status: string;
  passwordHash: string | null;
}

function fakeDb(rows: AccountRow[]) {
  const account = {
    findFirst: async ({ where }: { where: { role: string } }) =>
      rows.find((row) => row.role === where.role) ?? null,
    findUnique: async ({ where }: { where: { email: string } }) =>
      rows.find((row) => row.email === where.email) ?? null,
    create: async ({ data }: { data: Omit<AccountRow, 'id'> }) => {
      const row = { id: `new-${rows.length}`, ...data };
      rows.push(row);
      return row;
    },
    update: async ({ where, data }: { where: { id: string }; data: Partial<AccountRow> }) =>
      Object.assign(rows.find((row) => row.id === where.id)!, data),
  };
  return { account } as unknown as PrismaClient;
}

const PUBLIC_LOGIN = { email: 'admin@example.com', password: 'admin' };
const OWN_LOGIN = { email: 'Orga@Example.com', password: 'Long-Own-Passw0rd' };

describe('ensureDefaultAdmin', () => {
  beforeEach(() => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('refuses to create the first admin with the public default password in production', async () => {
    const rows: AccountRow[] = [];

    await expect(
      ensureDefaultAdmin(fakeDb(rows), { ...PUBLIC_LOGIN, isProduction: true }),
    ).rejects.toThrow(InsecureDefaultAdminError);
    expect(rows).toEqual([]);
  });

  it('does not promote an existing account with the public default password in production', async () => {
    const player = { id: 'p1', email: PUBLIC_LOGIN.email, role: 'player', status: 'active', passwordHash: 'old' };
    const rows: AccountRow[] = [{ ...player }];

    await expect(
      ensureDefaultAdmin(fakeDb(rows), { ...PUBLIC_LOGIN, isProduction: true }),
    ).rejects.toThrow(InsecureDefaultAdminError);
    expect(rows).toEqual([player]);
  });

  it('leaves an existing admin unchanged in production, even without own settings', async () => {
    const admin = { id: 'a1', email: 'boss@example.com', role: 'admin', status: 'active', passwordHash: 'old' };
    const rows: AccountRow[] = [{ ...admin }];

    const id = await ensureDefaultAdmin(fakeDb(rows), { ...PUBLIC_LOGIN, isProduction: true });

    expect(id).toBe('a1');
    expect(rows).toEqual([admin]);
  });

  it('creates the first admin with an own password in production', async () => {
    const rows: AccountRow[] = [];

    const id = await ensureDefaultAdmin(fakeDb(rows), { ...OWN_LOGIN, isProduction: true });

    expect(rows).toEqual([
      expect.objectContaining({ id, email: 'orga@example.com', role: 'admin', status: 'active' }),
    ]);
    expect(await bcrypt.compare(OWN_LOGIN.password, rows[0].passwordHash!)).toBe(true);
  });

  it('still creates the default admin outside production, with a warning', async () => {
    const rows: AccountRow[] = [];

    await ensureDefaultAdmin(fakeDb(rows), { ...PUBLIC_LOGIN, isProduction: false });

    expect(rows).toEqual([expect.objectContaining({ email: PUBLIC_LOGIN.email, role: 'admin' })]);
    expect(console.warn).toHaveBeenCalled();
  });
});
