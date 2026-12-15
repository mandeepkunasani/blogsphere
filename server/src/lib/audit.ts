import type { Request } from 'express';
import { prisma, Prisma } from './prisma.ts';

export async function audit(
  req: Request | null,
  action: string,
  entityType: string,
  entityId?: string | null,
  metadata?: Record<string, unknown>,
) {
  try {
    await prisma.auditLog.create({
      data: {
        actorId: req?.user?.id ?? null,
        action,
        entityType,
        entityId: entityId ?? null,
        metadata: (metadata ?? undefined) as Prisma.InputJsonValue | undefined,
        ipAddress: req?.ip ?? null,
      },
    });
  } catch (err) {
    console.error('audit log failed', err);
  }
}
