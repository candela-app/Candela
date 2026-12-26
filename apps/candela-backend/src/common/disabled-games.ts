import type { EntityManager } from 'typeorm';
import { DisabledGame } from '../entities/disabled-game.entity';

export async function disabledGameIds(manager: EntityManager): Promise<string[]> {
  const rows = await manager.getRepository(DisabledGame).find({ order: { moduleId: 'ASC' } });
  return rows.map((row) => row.moduleId);
}
