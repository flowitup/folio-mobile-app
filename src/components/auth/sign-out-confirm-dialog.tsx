import { useTranslation } from "react-i18next";

import { ConfirmDialog } from "@/components/ui/confirm-dialog";

type Props = {
  onCancel: () => void;
  onConfirm: () => void;
};

/**
 * B11 (po.md §12, owner line 11 = A): the one "Đăng xuất?" dialog, whether the user signs out
 * from the avatar's account sheet or from Cài đặt. The owner's texts word for word ("Đăng
 * xuất?" · "Bạn sẽ cần đăng nhập lại để dùng app." · "Hủy" / "Đăng xuất"), the screen reader
 * starting on "Hủy". Android Back and a tap on the scrim cancel (ConfirmDialog's Modal
 * `onRequestClose`), so the user stays signed in. Mount it only while asking.
 */
export function SignOutConfirmDialog({ onCancel, onConfirm }: Props) {
  const { t } = useTranslation();
  return (
    <ConfirmDialog
      visible
      title={t("shellSheets.signOutTitle")}
      message={t("shellSheets.signOutBody")}
      cancelLabel={t("common.cancel")}
      confirmLabel={t("home.signOut")}
      focusCancel
      onCancel={onCancel}
      onConfirm={onConfirm}
    />
  );
}
