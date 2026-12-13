import { Navigate, useParams } from "react-router-dom";

// A shared kiosk should never retain a private portal session.
export default function KioskStudentAuth() {
  const { locationSlug } = useParams();
  return (
    <Navigate
      replace
      to={locationSlug ? "/kiosk/" + encodeURIComponent(locationSlug) + "/checkin" : "/kiosk-home"}
    />
  );
}
