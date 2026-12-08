import type { OnApplicationBootstrap } from '@nestjs/common';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { PrismaService } from '../../prisma/prisma.service';

/** Splits `ADMIN_EMAILS` (comma-separated) into trimmed, lower-cased, unique addresses. */
export function parseAdminEmails(raw: string | undefined): string[] {
  if (!raw) return [];
  const emails = raw
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter((e) => e.length > 0 && e.includes('@'));
  return [...new Set(emails)];
}

/**
 * Promotes existing accounts listed in `ADMIN_EMAILS` to admin once, when
 * the API starts. Only accounts that already exist at start-up are touched,
 * and only upwards: removing an address later does not demote (use SQL).
 * Promotion is deliberately not done at sign-up or sign-in, because emails
 * are not verified - someone could otherwise register a listed address
 * first and become admin.
 */
@Injectable()
export class AdminEmailsBootstrap implements OnApplicationBootstrap {
  private readonly logger = new Logger(AdminEmailsBootstrap.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const emails = parseAdminEmails(this.config.get<string>('ADMIN_EMAILS'));
    if (emails.length === 0) return;
    const result = (await this.prisma.user.updateMany({
      where: { email: { in: emails, mode: 'insensitive' }, role: { not: 'admin' } },
      data: { role: 'admin' },
    })) as { count: number };
    if (result.count > 0) {
      this.logger.log(`ADMIN_EMAILS: promoted ${result.count} account(s) to admin`);
    }
  }
}
