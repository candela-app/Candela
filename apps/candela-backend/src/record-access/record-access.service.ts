import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { RecordAccessArea, RecordAccessItem } from '@candela/shared';
import { In, Repository } from 'typeorm';
import { RecordAccessLog } from '../entities/record-access-log.entity';
import { User } from '../entities/user.entity';

/** One page makes several requests at once. Repeats inside this window count as the same opening. */
export const SAME_VISIT_MS = 60 * 1000;
const LIST_LIMIT = 50;

@Injectable()
export class RecordAccessService {
  private readonly logger = new Logger(RecordAccessService.name);
  // In memory, so a restart can add one extra row per visit. It never hides a visit.
  private readonly recent = new Map<string, number>();

  constructor(
    @InjectRepository(RecordAccessLog) private readonly logs: Repository<RecordAccessLog>,
    @InjectRepository(User) private readonly users: Repository<User>,
  ) {}

  /** Never throws: a logging problem must not stop a doctor from reading a record. */
  async record(actorId: string, patientId: string, area: RecordAccessArea): Promise<void> {
    const now = Date.now();
    this.recent.forEach((at, key) => {
      if (now - at >= SAME_VISIT_MS) this.recent.delete(key);
    });
    const key = `${actorId}:${patientId}:${area}`;
    if (this.recent.has(key)) return;
    this.recent.set(key, now);
    try {
      await this.logs.insert({ actorId, patientId, area });
    } catch (err) {
      this.recent.delete(key);
      this.logger.error(`Could not log record access (${err instanceof Error ? err.name : 'unknown error'})`);
    }
  }

  async listForPatient(patientId: string): Promise<RecordAccessItem[]> {
    const rows = await this.logs.find({ where: { patientId }, order: { createdAt: 'DESC' }, take: LIST_LIMIT });
    const ids = Array.from(new Set(rows.map((row) => row.actorId)));
    const viewers = ids.length ? await this.users.find({ where: { id: In(ids) }, select: { id: true, name: true } }) : [];
    const names = new Map(viewers.map((viewer) => [viewer.id, viewer.name]));
    return rows.map((row) => ({
      id: row.id,
      viewerName: names.get(row.actorId) ?? 'Deleted doctor',
      area: row.area,
      at: row.createdAt.toISOString(),
    }));
  }
}
