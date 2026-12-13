import { AddCreditsModal } from "@/components/settings/CreditsCard";
export default function AddCreditModal({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  return isOpen ? (
    <AddCreditsModal onClose={onClose} onSuccess={onClose} />
  ) : null;
}
