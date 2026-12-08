import { act, fireEvent, screen } from "@testing-library/react-native";
import { renderRouter } from "expo-router/testing-library";
import { Text } from "react-native";

import i18n from "@/i18n";
import NotFoundScreen from "../../app/+not-found";

/**
 * An unknown path (an old deep link such as `folio://projects/<id>/expenses`, a mistyped URL)
 * used to show Expo's English "Unmatched Route" developer page. It now shows the web's 404
 * words in the app language and a way back to the overview.
 */
function Overview() {
  return <Text testID="page">overview</Text>;
}

async function renderAt(url: string) {
  await renderRouter(
    { index: Overview, "+not-found": NotFoundScreen },
    { initialUrl: url },
  );
}

afterEach(async () => {
  await act(() => i18n.changeLanguage("vi"));
});

describe("not-found screen", () => {
  it("answers an unknown path in Vietnamese, with the web's words", async () => {
    await renderAt("/projects/p1/expenses");

    expect(screen.getByTestId("not-found")).toBeTruthy();
    expect(screen.getByText("Không tìm thấy trang")).toBeTruthy();
    expect(
      screen.getByText(
        "Trang này không tồn tại, đã bị xóa hoặc bạn không có quyền truy cập.",
      ),
    ).toBeTruthy();
    expect(screen.getByText("Về Tổng quan")).toBeTruthy();
    expect(screen.queryByText(/Unmatched Route/i)).toBeNull();
    expect(screen.queryByTestId("page")).toBeNull();
  });

  it("takes the user back to the overview", async () => {
    await renderAt("/this-does-not-exist");

    await fireEvent.press(screen.getByTestId("not-found-home"));

    expect(screen.getByTestId("page")).toHaveTextContent("overview");
    expect(screen.queryByTestId("not-found")).toBeNull();
  });

  it("follows the app language", async () => {
    await act(() => i18n.changeLanguage("fr"));
    await renderAt("/nope");
    expect(screen.getByText("Page introuvable")).toBeTruthy();
    expect(screen.getByText("Retour à l'aperçu")).toBeTruthy();

    await act(() => i18n.changeLanguage("en"));
    expect(screen.getByText("Page not found")).toBeTruthy();
    expect(screen.getByText("Back to overview")).toBeTruthy();
  });
});
