import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import i18n from "@/i18n";
import { ProjectTopBar } from "@/components/shell/project-top-bar";
import { ShellProvider } from "@/components/shell/shell-context";
import { Input, Textarea } from "@/components/ui/input";
import { ScreenHeader } from "@/components/ui/screen-header";
import { InvoiceForm } from "@/features/invoices/invoice-form";

import {
  SAFE_AREA_METRICS,
  renderWithProviders,
} from "./helpers/release-qa-fixtures";

/**
 * Screen readers used to say only "text field" on every form built with the shared Input (its
 * label is a separate eyebrow Text), "button" on the header back chevron and the account
 * avatar's initial ("T"). Each now carries a name taken from text the screen already shows.
 */
jest.mock("expo-router", () => ({
  useRouter: () => ({
    push: jest.fn(),
    replace: jest.fn(),
    back: jest.fn(),
    navigate: jest.fn(),
    canGoBack: () => true,
  }),
  usePathname: () => "/",
  useFocusEffect: (cb: () => undefined | (() => void)) => {
    cb();
  },
}));

jest.mock("@/auth/auth-context", () => ({
  useAuth: () => ({
    user: {
      id: "u1",
      email: "chef@example.com",
      display_name: "Thanh Nguyễn",
      permissions: [],
      companies: [],
    },
  }),
}));

jest.mock("@/features/projects/selected-project", () => ({
  useSelectedProject: () => ({
    projectId: "p1",
    project: { id: "p1", name: "Villa Les Oliviers", my_permissions: [] },
    projects: [],
    isPending: false,
    isError: false,
    refetch: jest.fn(),
    select: jest.fn(),
  }),
}));

jest.mock("@/features/notes/notes-api", () => ({
  useNotifications: () => ({ data: { items: [], attendance_pending: [] } }),
  useDismissNotification: () => ({ mutate: jest.fn(), isPending: false }),
  useMarkActivityRead: () => ({ mutate: jest.fn() }),
}));

jest.mock("@react-native-community/datetimepicker", () => "DateTimePicker");
jest.mock("@/features/projects/use-project-can", () => ({
  useProjectCan: () => true,
}));
jest.mock("@/lib/files/pick", () => ({
  captureImage: jest.fn(),
  pickDocuments: jest.fn(),
  pickImages: jest.fn(),
}));
jest.mock("@/features/invoices/invoices-api", () => {
  const mutation = () => ({
    mutate: jest.fn(),
    mutateAsync: jest.fn(),
    isPending: false,
  });
  return {
    useInvoices: () => ({ data: { invoices: [] } }),
    usePaymentMethods: () => ({ data: [] }),
    useWorkers: () => ({ data: [] }),
    useInvoiceAttachments: () => ({
      data: [],
      isError: false,
      isPending: false,
      refetch: jest.fn(),
    }),
    useUploadAttachment: mutation,
    useRenameAttachment: mutation,
    useDeleteAttachment: mutation,
    openAttachment: jest.fn(),
  };
});

beforeEach(async () => {
  await i18n.changeLanguage("fr");
});

afterAll(async () => {
  await i18n.changeLanguage("en");
});

describe("shared Input", () => {
  it("is named by its label", async () => {
    await renderWithProviders(
      <>
        <Input testID="amount" label="Montant TTC" />
        <Textarea testID="note" label="Note" />
      </>,
    );
    expect(screen.getByLabelText("Montant TTC")).toBe(
      screen.getByTestId("amount"),
    );
    expect(screen.getByLabelText("Note")).toBe(screen.getByTestId("note"));
  });

  it("keeps a name the caller gives explicitly", async () => {
    await renderWithProviders(
      <Input
        testID="amount"
        label="Montant"
        accessibilityLabel="Montant de la facture"
      />,
    );
    expect(screen.getByTestId("amount")).toHaveProp(
      "accessibilityLabel",
      "Montant de la facture",
    );
    expect(screen.queryByLabelText("Montant")).toBeNull();
  });

  it("names every field of the expense form after its label", async () => {
    await renderWithProviders(
      <InvoiceForm
        projectId="p1"
        companyId={null}
        initialType="others"
        submitting={false}
        onSubmit={jest.fn()}
      />,
    );
    const labelled = [
      ["invoice-item-0-description", "invoices.form.description"],
      ["invoice-item-0-quantity", "invoices.form.quantity"],
      ["invoice-item-0-price", "invoices.form.unitPrice"],
      ["invoice-item-0-vat", "invoices.form.vatRate"],
      ["invoice-notes", "invoices.form.notes"],
    ] as const;
    for (const [testID, key] of labelled) {
      const label = i18n.t(key);
      expect(label).not.toBe(key);
      expect(screen.getByLabelText(label)).toBe(screen.getByTestId(testID));
    }
    // The recipient fields change their label with the expense type: each still has one.
    for (const testID of ["invoice-recipient", "invoice-recipient-address"]) {
      const field = screen.getByTestId(testID);
      expect(field.props.accessibilityLabel).toEqual(expect.any(String));
      expect(field.props.accessibilityLabel.length).toBeGreaterThan(0);
      expect(screen.getByLabelText(field.props.accessibilityLabel)).toBe(field);
    }
  });
});

describe("header buttons", () => {
  it("names the back chevron", async () => {
    await renderWithProviders(<ScreenHeader title="Photos" back />);
    expect(screen.getByLabelText("Retour")).toBe(
      screen.getByTestId("header-back"),
    );
  });

  it("names the account avatar after the account, not its initial, with the word 'account' (S-8)", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: 0 } },
    });
    await render(
      <SafeAreaProvider initialMetrics={SAFE_AREA_METRICS}>
        <QueryClientProvider client={queryClient}>
          <ShellProvider>
            <ProjectTopBar />
          </ShellProvider>
        </QueryClientProvider>
      </SafeAreaProvider>,
    );
    // This block runs in French.
    expect(screen.getByLabelText("Compte : Thanh Nguyễn")).toBe(
      screen.getByTestId("top-bar-account"),
    );
    await act(() => i18n.changeLanguage("vi"));
    expect(screen.getByLabelText("Tài khoản: Thanh Nguyễn")).toBe(
      screen.getByTestId("top-bar-account"),
    );
  });
});
