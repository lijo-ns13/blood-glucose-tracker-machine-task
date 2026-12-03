import { useRef, useState, type FormEvent } from "react";
import {
  readingSlots,
  type ReadingFormProps,
  type ReadingFormValues,
  type ReadingSlot,
} from "../types";

interface ReadingFormFields {
  date: string;
  slot: ReadingSlot | "";
  value: string;
}

interface FieldErrors {
  date?: string;
  slot?: string;
  value?: string;
}

interface ApiErrorData {
  code?: unknown;
  message?: unknown;
  errors?: unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function getLocalDate(): string {
  const date = new Date();
  const year = date.getFullYear().toString().padStart(4, "0");
  const month = (date.getMonth() + 1).toString().padStart(2, "0");
  const day = date.getDate().toString().padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function isValidCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number(value.slice(0, 4)) < 1900) {
    return false;
  }

  const date = new Date(`${value}T00:00:00.000Z`);
  return (
    Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
  );
}

function validateFields(fields: ReadingFormFields): FieldErrors {
  const errors: FieldErrors = {};

  if (!fields.date.trim()) {
    errors.date = "Date is required.";
  } else if (!isValidCalendarDate(fields.date)) {
    errors.date = "Please enter a valid date in YYYY-MM-DD format.";
  } else if (fields.date > getLocalDate()) {
    errors.date = "Date cannot be in the future.";
  }

  if (!fields.slot) {
    errors.slot = "Please select a reading slot.";
  }

  const value = fields.value.trim();
  if (!value) {
    errors.value = "Glucose value is required.";
  } else if (!/^\d+$/.test(value)) {
    errors.value = "Glucose value must be a whole number.";
  } else if (Number(value) < 40) {
    errors.value = "Glucose value must be at least 40 mg/dL.";
  } else if (Number(value) > 600) {
    errors.value = "Glucose value must not exceed 600 mg/dL.";
  }

  return errors;
}

function getApiErrorData(error: unknown): ApiErrorData | undefined {
  if (!isRecord(error)) {
    return undefined;
  }

  if (isRecord(error.response) && isRecord(error.response.data)) {
    return error.response.data;
  }

  return error;
}

function mapFieldErrors(value: unknown): FieldErrors {
  if (!Array.isArray(value)) {
    return {};
  }

  const fieldErrors: FieldErrors = {};
  for (const item of value) {
    if (
      !isRecord(item) ||
      typeof item.field !== "string" ||
      typeof item.message !== "string"
    ) {
      continue;
    }

    const field =
      item.field === "glucoseValue" || item.field === "readingValue"
        ? "value"
        : item.field;
    if (field === "date" || field === "slot" || field === "value") {
      fieldErrors[field] = item.message;
    }
  }
  return fieldErrors;
}

function getSubmissionError(error: unknown): {
  fieldErrors: FieldErrors;
  message: string;
} {
  const payload = getApiErrorData(error);
  const code = typeof payload?.code === "string" ? payload.code : "";
  const message = typeof payload?.message === "string" ? payload.message : "";

  if (
    code === "DUPLICATE_SLOT" ||
    code === "DUPLICATE_READING_SLOT" ||
    /duplicate.*slot|slot.*already exists/i.test(message)
  ) {
    return {
      fieldErrors: {},
      message: "A reading for this slot already exists on this date.",
    };
  }

  if (
    code === "MAX_READINGS_PER_DAY" ||
    code === "MAX_DAILY_READINGS" ||
    code === "MAX_READINGS_REACHED" ||
    /maximum.*four|four.*readings/i.test(message)
  ) {
    return {
      fieldErrors: {},
      message: "You can record a maximum of four readings per day.",
    };
  }

  const fieldErrors = mapFieldErrors(payload?.errors);
  if (Object.keys(fieldErrors).length > 0) {
    return {
      fieldErrors,
      message: "Please correct the highlighted fields.",
    };
  }

  return {
    fieldErrors: {},
    message: "We could not save your reading. Please try again.",
  };
}

function isReadingSlot(value: string): value is ReadingSlot {
  return readingSlots.some((slot) => slot === value);
}

function getInitialFields(
  initialReading?: ReadingFormValues,
): ReadingFormFields {
  return {
    date: initialReading?.date ?? getLocalDate(),
    slot: initialReading?.slot ?? "",
    value: initialReading ? String(initialReading.value) : "",
  };
}

export function ReadingForm({ initialReading, onSubmit }: ReadingFormProps) {
  const [fields, setFields] = useState(() => getInitialFields(initialReading));
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submissionInProgress = useRef(false);

  function updateField<Field extends keyof ReadingFormFields>(
    field: Field,
    value: ReadingFormFields[Field],
  ) {
    setFields((current) => ({ ...current, [field]: value }));
    setFieldErrors((current) => {
      const next = { ...current };
      delete next[field];
      return next;
    });
    setFormError("");
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submissionInProgress.current) {
      return;
    }

    const nextErrors = validateFields(fields);
    setFieldErrors(nextErrors);
    setFormError("");

    if (Object.keys(nextErrors).length > 0 || !isReadingSlot(fields.slot)) {
      return;
    }

    submissionInProgress.current = true;
    setIsSubmitting(true);

    try {
      await onSubmit({
        date: fields.date,
        slot: fields.slot,
        value: Number(fields.value),
      });
    } catch (error: unknown) {
      const submissionError = getSubmissionError(error);
      setFieldErrors(submissionError.fieldErrors);
      setFormError(submissionError.message);
    } finally {
      submissionInProgress.current = false;
      setIsSubmitting(false);
    }
  }

  return (
    <form aria-label="Glucose reading form" noValidate onSubmit={handleSubmit}>
      <div className="form-field">
        <label htmlFor="reading-date">Date</label>
        <input
          autoComplete="off"
          id="reading-date"
          inputMode="numeric"
          name="date"
          onChange={(event) => updateField("date", event.currentTarget.value)}
          placeholder="YYYY-MM-DD"
          type="text"
          value={fields.date}
          aria-describedby={fieldErrors.date ? "reading-date-error" : undefined}
          aria-invalid={Boolean(fieldErrors.date)}
        />
        {fieldErrors.date && (
          <p id="reading-date-error" className="field-error" role="alert">
            {fieldErrors.date}
          </p>
        )}
      </div>

      <div className="form-field">
        <label htmlFor="reading-slot">Reading slot</label>
        <select
          id="reading-slot"
          name="slot"
          onChange={(event) =>
            updateField("slot", event.currentTarget.value as ReadingSlot | "")
          }
          value={fields.slot}
          aria-describedby={fieldErrors.slot ? "reading-slot-error" : undefined}
          aria-invalid={Boolean(fieldErrors.slot)}
        >
          <option value="">Select a reading slot</option>
          {readingSlots.map((slot) => (
            <option key={slot} value={slot}>
              {slot
                .replaceAll("_", " ")
                .toLowerCase()
                .replace(/^\w/, (letter) => letter.toUpperCase())}
            </option>
          ))}
        </select>
        {fieldErrors.slot && (
          <p id="reading-slot-error" className="field-error" role="alert">
            {fieldErrors.slot}
          </p>
        )}
      </div>

      <div className="form-field">
        <label htmlFor="reading-value">Glucose value (mg/dL)</label>
        <input
          id="reading-value"
          inputMode="decimal"
          max="600"
          min="40"
          name="value"
          onChange={(event) => updateField("value", event.currentTarget.value)}
          step="any"
          type="number"
          value={fields.value}
          aria-describedby={
            fieldErrors.value ? "reading-value-error" : undefined
          }
          aria-invalid={Boolean(fieldErrors.value)}
        />
        {fieldErrors.value && (
          <p id="reading-value-error" className="field-error" role="alert">
            {fieldErrors.value}
          </p>
        )}
      </div>

      {formError && (
        <p className="form-error" role="alert">
          {formError}
        </p>
      )}

      <button disabled={isSubmitting} type="submit">
        {isSubmitting
          ? "Saving…"
          : initialReading
            ? "Update reading"
            : "Save reading"}
      </button>
    </form>
  );
}
