import type { BottomSheetModal } from "@gorhom/bottom-sheet";
import { useRef } from "react";
import { useTranslation } from "react-i18next";

import { businessToday, formatDate } from "@/lib/format/date";

import { bankRemainingSheet, buildBankExplainer } from "./bank-explainer";
import type { BankExplainerMeta, BankExplainerRow } from "./bank-explainer";
import {
  ExplainerLine,
  ExplainerLink,
  ExplainerNote,
  ExplainerSheet,
  ExplainerTrigger,
} from "./explainer-sheet";

export type BankRemainingExplainerProps = {
  /** The site's bank credit, as the home holds it (`budget` when the site uses a bank credit). */
  credit: number | null | undefined;
  /** The home's own list answer's meta (no second request). */
  meta: BankExplainerMeta | null | undefined;
  /** The same answer's rows: only the bank kinds are read, for their dates. */
  rows: BankExplainerRow[];
  /** The home's own "Chưa giải ngân" string: the result is printed as given, never added again. */
  figureText: string;
  siteName: string | undefined;
  /** The (i)'s colour: the caption's own. */
  color: string;
  onRetry: () => void;
  /** "Xem {n} lần giải ngân": the Chi phí list on "Giải ngân". */
  onOpenReleases: () => void;
  /** "Xem {n} khoản khách trả": the Chi phí list on the client payments. */
  onOpenClientPayments: () => void;
};

/**
 * The (i) of "Chưa giải ngân" and its sheet (S3-MOB-13, po.md §11.4; sprint-3 po.md §17.8, §14.5,
 * §14.8; D2 `explainer-chua-giai-ngan-*`): the web's `buildBankExplainer` on the phone's list
 * meta. Credit − Giải ngân − bank refunds − marked client payments = the home's own string; the
 * unmarked client payments and G11's flagged releases in the "Không trừ:" box. LOCAL: not mounted
 * yet (the mount goes in MB's `overview-hero.tsx`, in MB's window).
 */
export function BankRemainingExplainer({
  credit,
  meta,
  rows,
  figureText,
  siteName,
  color,
  onRetry,
  onOpenReleases,
  onOpenClientPayments,
}: BankRemainingExplainerProps) {
  const { t } = useTranslation();
  const ref = useRef<BottomSheetModal>(null);
  const name = t("explainer.bank.figure");
  const sheet = bankRemainingSheet(
    buildBankExplainer(credit, meta, rows),
    figureText,
    t,
  );
  const note = [sheet.notDeducted, sheet.notBankLine]
    .filter((line): line is string => Boolean(line))
    .join("\n");
  const today = formatDate(businessToday());
  const open = (go: () => void) => () => {
    ref.current?.dismiss();
    go();
  };
  return (
    <>
      <ExplainerTrigger
        testID="bank-remaining-explainer"
        name={name}
        color={color}
        onPress={() => ref.current?.present()}
      />
      <ExplainerSheet
        ref={ref}
        name={name}
        context={siteName ? `${siteName} · ${today}` : today}
        equation={sheet.equation}
        reading={sheet.reading}
        onRetry={onRetry}
      >
        {sheet.cashLine ? (
          <ExplainerLine testID="explainer-bank-cash" text={sheet.cashLine} />
        ) : null}
        {note ? (
          <ExplainerNote
            testID="explainer-bank-not-deducted"
            label={t("explainer.notDeducted")}
            text={note}
          />
        ) : null}
        {sheet.seeReleases ? (
          <ExplainerLink
            testID="explainer-bank-see-releases"
            label={sheet.seeReleases}
            onPress={open(onOpenReleases)}
          />
        ) : null}
        {sheet.seeClientPayments ? (
          <ExplainerLink
            testID="explainer-bank-see-client-payments"
            label={sheet.seeClientPayments}
            onPress={open(onOpenClientPayments)}
          />
        ) : null}
      </ExplainerSheet>
    </>
  );
}
