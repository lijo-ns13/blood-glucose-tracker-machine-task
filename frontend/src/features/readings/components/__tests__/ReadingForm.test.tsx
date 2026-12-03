import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ReadingForm } from "../ReadingForm";
import type { ReadingFormProps, ReadingFormValues } from "../../types";

function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

const existingReading: ReadingFormValues = {
  date: todayUtc(),
  slot: "MORNING",
  value: 110,
};

function renderForm(overrides: Partial<ReadingFormProps> = {}) {
  const onSubmit = overrides.onSubmit ?? vi.fn(async () => {});
  render(<ReadingForm onSubmit={onSubmit} {...overrides} />);
  return { onSubmit };
}

async function fillValidForm(user: ReturnType<typeof userEvent.setup>) {
  await user.clear(screen.getByRole("textbox", { name: "Date" }));
  await user.type(
    screen.getByRole("textbox", { name: "Date" }),
    existingReading.date,
  );
  await user.selectOptions(
    screen.getByRole("combobox", { name: "Reading slot" }),
    "AFTERNOON",
  );
  await user.type(
    screen.getByRole("spinbutton", { name: "Glucose value (mg/dL)" }),
    "110",
  );
}

function tomorrowUtcDate(): string {
  const tomorrow = new Date();
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  return tomorrow.toISOString().slice(0, 10);
}

describe("ReadingForm rendering", () => {
  it("renders the date, slot, glucose value, and submit controls", () => {
    renderForm();

    expect(
      screen.getByRole("form", { name: "Glucose reading form" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Date" })).toBeInTheDocument();
    expect(
      screen.getByRole("combobox", { name: "Reading slot" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("spinbutton", { name: "Glucose value (mg/dL)" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Save reading" }),
    ).toBeInTheDocument();
  });

  it("populates all existing values in edit mode", () => {
    renderForm({ initialReading: existingReading });

    expect(screen.getByRole("textbox", { name: "Date" })).toHaveValue(
      existingReading.date,
    );
    expect(screen.getByRole("combobox", { name: "Reading slot" })).toHaveValue(
      existingReading.slot,
    );
    expect(
      screen.getByRole("spinbutton", { name: "Glucose value (mg/dL)" }),
    ).toHaveValue(110);
    expect(
      screen.getByRole("button", { name: "Update reading" }),
    ).toBeInTheDocument();
  });
});

describe("ReadingForm validation", () => {
  it("requires a glucose value and does not submit invalid data", async () => {
    const user = userEvent.setup();
    const { onSubmit } = renderForm();
    await user.selectOptions(
      screen.getByRole("combobox", { name: "Reading slot" }),
      "MORNING",
    );
    await user.click(screen.getByRole("button", { name: "Save reading" }));

    expect(
      await screen.findByText("Glucose value is required."),
    ).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it.each([
    ["39", "Glucose value must be at least 40 mg/dL."],
    ["601", "Glucose value must not exceed 600 mg/dL."],
    ["110.5", "Glucose value must be a whole number."],
  ])("rejects glucose value %s", async (value, message) => {
    const user = userEvent.setup();
    const { onSubmit } = renderForm();
    await fillValidForm(user);
    const glucoseInput = screen.getByRole("spinbutton", {
      name: "Glucose value (mg/dL)",
    });
    await user.clear(glucoseInput);
    await user.type(glucoseInput, value);
    await user.click(screen.getByRole("button", { name: "Save reading" }));

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("requires a date", async () => {
    const user = userEvent.setup();
    const { onSubmit } = renderForm();
    await fillValidForm(user);
    const dateInput = screen.getByRole("textbox", { name: "Date" });
    await user.clear(dateInput);
    await user.click(screen.getByRole("button", { name: "Save reading" }));

    expect(await screen.findByText("Date is required.")).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("rejects invalid calendar dates", async () => {
    const user = userEvent.setup();
    const { onSubmit } = renderForm();
    await fillValidForm(user);
    const dateInput = screen.getByRole("textbox", { name: "Date" });
    await user.clear(dateInput);
    await user.type(dateInput, "2020-02-30");
    await user.click(screen.getByRole("button", { name: "Save reading" }));

    expect(
      await screen.findByText(
        "Please enter a valid date in YYYY-MM-DD format.",
      ),
    ).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("rejects future dates", async () => {
    const user = userEvent.setup();
    const { onSubmit } = renderForm();
    await fillValidForm(user);
    const dateInput = screen.getByRole("textbox", { name: "Date" });
    await user.clear(dateInput);
    await user.type(dateInput, tomorrowUtcDate());
    await user.click(screen.getByRole("button", { name: "Save reading" }));

    expect(
      await screen.findByText("Date cannot be in the future."),
    ).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("requires a reading slot", async () => {
    const user = userEvent.setup();
    const { onSubmit } = renderForm();
    await user.type(
      screen.getByRole("spinbutton", { name: "Glucose value (mg/dL)" }),
      "110",
    );
    await user.click(screen.getByRole("button", { name: "Save reading" }));

    expect(
      await screen.findByText("Please select a reading slot."),
    ).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });
});

describe("ReadingForm submission", () => {
  it("submits the parsed date, slot, and numeric glucose value", async () => {
    const user = userEvent.setup();
    const { onSubmit } = renderForm();
    await fillValidForm(user);
    await user.click(screen.getByRole("button", { name: "Save reading" }));

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith({
        date: existingReading.date,
        slot: "AFTERNOON",
        value: 110,
      });
    });
  });

  it("disables submission while processing and prevents duplicate submissions", async () => {
    const user = userEvent.setup();
    let resolveRequest: (() => void) | undefined;
    const pendingRequest = new Promise<void>((resolve) => {
      resolveRequest = resolve;
    });
    const onSubmit = vi.fn(() => pendingRequest);
    renderForm({ onSubmit });
    await fillValidForm(user);
    await user.click(screen.getByRole("button", { name: "Save reading" }));

    const loadingButton = screen.getByRole("button", { name: "Saving…" });
    expect(loadingButton).toBeDisabled();
    await user.click(loadingButton);

    expect(onSubmit).toHaveBeenCalledTimes(1);
    resolveRequest?.();
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Save reading" }),
      ).toBeEnabled(),
    );
  });
});

describe("ReadingForm edit mode", () => {
  it("submits an updated slot and glucose value for today's reading", async () => {
    const user = userEvent.setup();
    const { onSubmit } = renderForm({ initialReading: existingReading });
    const dateInput = screen.getByRole("textbox", { name: "Date" });
    const slotInput = screen.getByRole("combobox", { name: "Reading slot" });
    const glucoseInput = screen.getByRole("spinbutton", {
      name: "Glucose value (mg/dL)",
    });

    await user.clear(dateInput);
    await user.type(dateInput, existingReading.date);
    await user.selectOptions(slotInput, "NIGHT");
    await user.clear(glucoseInput);
    await user.type(glucoseInput, "145");
    await user.click(screen.getByRole("button", { name: "Update reading" }));

    await waitFor(() => {
      expect(onSubmit).toHaveBeenCalledWith({
        date: existingReading.date,
        slot: "NIGHT",
        value: 145,
      });
    });
  });

  it("does not allow changing an existing reading to another date", async () => {
    const user = userEvent.setup();
    const { onSubmit } = renderForm({ initialReading: existingReading });
    const dateInput = screen.getByRole("textbox", { name: "Date" });

    await user.clear(dateInput);
    await user.type(dateInput, "2020-12-04");
    await user.click(screen.getByRole("button", { name: "Update reading" }));

    expect(
      await screen.findByText("Readings can only be recorded for today."),
    ).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });
});

describe("ReadingForm API errors", () => {
  it("maps backend errors for date, slot, and value onto their fields", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn(async () => {
      throw {
        response: {
          data: {
            success: false,
            message: "Validation failed",
            errors: [
              { field: "date", message: "Backend date validation failed." },
              { field: "slot", message: "Backend slot validation failed." },
              { field: "value", message: "Backend value validation failed." },
            ],
          },
        },
      };
    });
    renderForm({ onSubmit });
    await fillValidForm(user);
    await user.click(screen.getByRole("button", { name: "Save reading" }));

    expect(
      await screen.findByText("Backend date validation failed."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Backend slot validation failed."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Backend value validation failed."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Please correct the highlighted fields."),
    ).toBeInTheDocument();
  });

  it("shows backend field validation errors", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn(async () => {
      throw {
        response: {
          data: {
            code: "VALIDATION_ERROR",
            message: "Validation failed",
            errors: [
              {
                field: "value",
                message: "Value is outside the allowed range.",
              },
            ],
          },
        },
      };
    });
    renderForm({ onSubmit });
    await fillValidForm(user);
    await user.click(screen.getByRole("button", { name: "Save reading" }));

    expect(
      await screen.findByText("Value is outside the allowed range."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Please correct the highlighted fields."),
    ).toBeInTheDocument();
  });

  it("shows the duplicate slot message", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn(async () => {
      throw Object.assign(new Error("Conflict"), { code: "DUPLICATE_SLOT" });
    });
    renderForm({ onSubmit });
    await fillValidForm(user);
    await user.click(screen.getByRole("button", { name: "Save reading" }));

    expect(
      await screen.findByText(
        "A reading for this slot already exists on this date.",
      ),
    ).toBeInTheDocument();
  });

  it("shows the maximum four readings message", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn(async () => {
      throw Object.assign(new Error("Limit reached"), {
        code: "MAX_READINGS_PER_DAY",
      });
    });
    renderForm({ onSubmit });
    await fillValidForm(user);
    await user.click(screen.getByRole("button", { name: "Save reading" }));

    expect(
      await screen.findByText(
        "You can record a maximum of four readings per day.",
      ),
    ).toBeInTheDocument();
  });

  it("shows a friendly message for unexpected API errors", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn(async () => {
      throw new Error("Database connection password leaked");
    });
    renderForm({ onSubmit });
    await fillValidForm(user);
    await user.click(screen.getByRole("button", { name: "Save reading" }));

    expect(
      await screen.findByText(
        "We could not save your reading. Please try again.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Database connection password leaked"),
    ).not.toBeInTheDocument();
  });
});
