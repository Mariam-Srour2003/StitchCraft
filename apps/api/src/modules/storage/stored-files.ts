import type { PrismaService } from '../../prisma/prisma.service';

/** A conversion still running needs its photo; the worker reads it from storage. */
const ACTIVE_JOB_STATUSES = ['queued', 'processing'];

/**
 * True while some record still needs the uploaded photo at `key`:
 *
 * - a project whose `sourceImageRef` is `key`, or
 * - a conversion job made from it that is still queued or processing, or
 * - a pattern made from it: any pattern whose `meta.sourceConversionJobId`
 *   names such a job (duplicates copy that field, so they count too), or a
 *   job's `resultPatternId` that still exists.
 *
 * A finished (completed or failed) job alone does not keep its photo: the
 * worker is the only reader of `params.sourceImageRef`, and BullMQ does not
 * retry a failed conversion. The job row stays as history; its key then
 * points at a deleted file, which nothing serves or signs.
 */
export async function isPhotoInUse(prisma: PrismaService, key: string): Promise<boolean> {
  if ((await prisma.project.count({ where: { sourceImageRef: key } })) > 0) return true;

  const jobs: { id: string; status: string; resultPatternId: string | null }[] =
    await prisma.conversionJob.findMany({
      where: { params: { path: ['sourceImageRef'], equals: key } },
      select: { id: true, status: true, resultPatternId: true },
    });
  if (jobs.length === 0) return false;
  if (jobs.some((job) => ACTIVE_JOB_STATUSES.includes(job.status))) return true;

  const resultPatternIds = jobs
    .map((job) => job.resultPatternId)
    .filter((id): id is string => typeof id === 'string');
  const patternsMadeFromIt = await prisma.pattern.count({
    where: {
      OR: [
        ...jobs.map((job) => ({ meta: { path: ['sourceConversionJobId'], equals: job.id } })),
        ...(resultPatternIds.length > 0 ? [{ id: { in: resultPatternIds } }] : []),
      ],
    },
  });
  return patternsMadeFromIt > 0;
}

/** `meta.sourceConversionJobId` of a pattern, if it was made by a conversion. */
export function sourceConversionJobId(meta: unknown): string | null {
  const id = (meta as { sourceConversionJobId?: unknown } | null)?.sourceConversionJobId;
  return typeof id === 'string' && id.length > 0 ? id : null;
}
