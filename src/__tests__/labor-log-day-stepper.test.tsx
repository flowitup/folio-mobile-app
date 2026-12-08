import { fireEvent, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import "@/i18n";
import { BUTTON_MIN_HEIGHT } from "@/components/ui/button";
import { LogDaySheet } from "@/features/labor/labor-sheets";
import {
  WORKER_MINH,
  renderWithProviders,
} from "./helpers/release-qa-fixtures";

/**
 * P-11: the extra-hours stepper keeps "0 h" on one line and touch-size buttons (44 pt iOS,
 * 48 dp Android since J2-004).
 */
it("keeps the extra hours on one line between touch-size buttons", async () => {
  await renderWithProviders(
    <LogDaySheet
      date="2026-11-20"
      workers={[WORKER_MINH]}
      loggedWorkerIds={new Set()}
      lastDayEntries={[]}
      submitting={false}
      onSubmit={jest.fn()}
    />,
  );
  await fireEvent.press(screen.getByTestId(`log-tile-${WORKER_MINH.id}`));

  const value = screen.getByTestId(`log-supp-value-${WORKER_MINH.id}`);
  expect(value).toHaveTextContent("0 h");
  expect(value.props.numberOfLines).toBe(1);
  for (const id of ["minus", "plus"])
    expect(
      StyleSheet.flatten(
        screen.getByTestId(`log-supp-${id}-${WORKER_MINH.id}`).props.style,
      ),
    ).toMatchObject({
      minWidth: BUTTON_MIN_HEIGHT.sm,
      minHeight: BUTTON_MIN_HEIGHT.sm,
    });

  await fireEvent.press(screen.getByTestId(`log-supp-plus-${WORKER_MINH.id}`));
  expect(
    screen.getByTestId(`log-supp-value-${WORKER_MINH.id}`),
  ).toHaveTextContent("1 h");
});
