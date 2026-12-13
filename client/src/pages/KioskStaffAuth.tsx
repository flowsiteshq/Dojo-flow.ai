import { useParams } from "react-router-dom";
import StaffAuth from "./StaffAuth";

export default function KioskStaffAuth() {
  const { locationSlug } = useParams();
  return <StaffAuth locationSlug={locationSlug} />;
}
