export const readingSlots = [
  "MORNING",
  "AFTERNOON",
  "EVENING",
  "NIGHT",
] as const;

export type ReadingSlot = (typeof readingSlots)[number];

export interface ReadingFormValues {
  date: string;
  slot: ReadingSlot;
  value: number;
}

export interface ReadingFormProps {
  initialReading?: ReadingFormValues;
  onSubmit: (reading: ReadingFormValues) => Promise<void>;
}
