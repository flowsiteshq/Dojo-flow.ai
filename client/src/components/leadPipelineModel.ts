export const pipelineStages = {
  new_lead: "New lead",
  attempting_contact: "Attempting contact",
  contact_made: "Contact made",
  intro_scheduled: "Intro scheduled",
  offer_presented: "Offer presented",
  enrolled: "Enrolled",
  nurture: "Nurture",
  lost_winback: "Lost / winback",
} as const;
export type Stage = keyof typeof pipelineStages;
export const stages = Object.keys(pipelineStages) as Stage[];
export interface Lead {
  id: number;
  trial?: { id: number; startsAt: string };
  first_name: string;
  last_name: string;
  email: string | null;
  phone: string | null;
  source: string | null;
  notes: string | null;
  message: string | null;
  interested_program: string | null;
  next_follow_up: string | null;
  lead_score: number;
  status: Stage;
  updated_at: string;
  created_at: string;
}
export function displayName(lead: Lead) {
  return (
    [lead.first_name, lead.last_name].filter(Boolean).join(" ").trim() ||
    "Lead #" + lead.id
  );
}
export function localDay(now = new Date()) {
  return [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0"),
  ].join("-");
}
export function followUp(lead: Lead, today = localDay()) {
  const day = lead.next_follow_up;
  if (!day || lead.status === "enrolled" || lead.status === "lost_winback")
    return null;
  return day === today ? "Today" : day < today ? "Overdue" : "Upcoming";
}
export type LeadFilter =
  | "all"
  | "open"
  | "due"
  | "upcoming"
  | "enrolled"
  | "trial";
export function filterLeads(
  leads: Lead[],
  query: string,
  filter: LeadFilter,
  today = localDay()
) {
  const key = query.trim().toLowerCase();
  const phone = /^[+\d ().-]+$/.test(key) ? key.replace(/\D/g, "") : "";
  return leads.filter(lead => {
    const follow = followUp(lead, today);
    if (
      filter === "open" &&
      (lead.status === "enrolled" || lead.status === "lost_winback")
    )
      return false;
    if (filter === "due" && follow !== "Today" && follow !== "Overdue")
      return false;
    if (filter === "trial" && !lead.trial) return false;
    if (filter === "upcoming" && follow !== "Upcoming") return false;
    if (filter === "enrolled" && lead.status !== "enrolled") return false;
    return (
      !key ||
      [
        displayName(lead),
        lead.source,
        lead.interested_program,
        lead.email,
        lead.phone,
        pipelineStages[lead.status],
      ].some(value => value?.toLowerCase().includes(key)) ||
      (!!phone && !!lead.phone?.replace(/\D/g, "").includes(phone))
    );
  });
}
