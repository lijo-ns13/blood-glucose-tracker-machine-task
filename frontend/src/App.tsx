import { useState } from "react";
import { ReadingForm } from "./features/readings/components/ReadingForm";
import type { ReadingFormValues } from "./features/readings/types";

export function App() {
  const [lastSubmittedReading, setLastSubmittedReading] =
    useState<ReadingFormValues | null>(null);

  return (
    <main className="app-shell">
      <p className="eyebrow">Sweety</p>
      <h1>Blood glucose tracker</h1>
      <p>Record a glucose reading to keep track of your day.</p>
      <ReadingForm
        onSubmit={async (reading) => {
          setLastSubmittedReading(reading);
        }}
      />
      {lastSubmittedReading && (
        <p className="success-message" role="status">
          Reading recorded locally: {lastSubmittedReading.value} mg/dL.
        </p>
      )}
    </main>
  );
}
