import type { PrismaClient } from '@prisma/client';
import { PUBLIC_DEFAULT_ADMIN_PASSWORD } from '../config/secrets';
import { AccountService } from './account.service';

export class InsecureDefaultAdminError extends Error {}

export interface DefaultAdminSettings {
  email: string;
  password: string;
  isProduction: boolean;
}

/**
 * Returns the id of an admin account and creates the first one if there is
 * none yet. An existing admin is never changed.
 */
export async function ensureDefaultAdmin(
  prisma: PrismaClient,
  settings: DefaultAdminSettings,
): Promise<string> {
  const existingAdmin = await prisma.account.findFirst({
    where: { role: 'admin' },
    select: { id: true },
  });

  if (existingAdmin) {
    return existingAdmin.id;
  }

  if (settings.isProduction && settings.password === PUBLIC_DEFAULT_ADMIN_PASSWORD) {
    throw new InsecureDefaultAdminError(
      'No admin account exists yet. Set DEFAULT_ADMIN_EMAIL and your own DEFAULT_ADMIN_PASSWORD to create the first one.',
    );
  }

  const email = settings.email.toLowerCase();
  const passwordHash = await new AccountService(prisma).hashPassword(settings.password);

  const existingByEmail = await prisma.account.findUnique({
    where: { email },
  });

  const account = existingByEmail
    ? await prisma.account.update({
        where: { id: existingByEmail.id },
        data: { role: 'admin', status: 'active', passwordHash },
      })
    : await prisma.account.create({
        data: { email, passwordHash, role: 'admin', status: 'active' },
      });

  if (settings.password === PUBLIC_DEFAULT_ADMIN_PASSWORD) {
    console.warn('[Bootstrap] Default admin password is set to "admin". Please change it.');
  }

  return account.id;
}
