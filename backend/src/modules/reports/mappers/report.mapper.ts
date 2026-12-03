import type { GlucoseReading } from '@prisma/client';
import type { ReadingDto } from '../../readings/dto/reading.dto';

export function toReadingDto(reading: GlucoseReading): ReadingDto {
  return {
    id: reading.id,
    date: reading.date.toISOString().slice(0, 10),
    slot: reading.slot,
    value: reading.value,
    createdAt: reading.createdAt.toISOString(),
    updatedAt: reading.updatedAt.toISOString(),
  };
}
