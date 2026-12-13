import { SchoolInterestForm, useSchoolLink } from "@/pages/LeadCapture";
import { useKioskTimeout } from "@/components/FrontDeskRequest";
export default function KioskNewStudent() {
  const { slug } = useSchoolLink();
  useKioskTimeout(slug);
  return <SchoolInterestForm source="New visitor" />;
}
