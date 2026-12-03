export const readingSlots = [
  "MORNING",
  "AFTER_BREAKFAST",
  "AFTER_LUNCH",
  "AFTER_DINNER",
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
