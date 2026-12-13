type Invoice = {
  id: number;
  studentId: number;
  firstName: string;
  lastName: string;
  amount: number;
  dueDate: string | Date;
  status: "pending" | "paid" | "overdue" | "cancelled";
};

// The member and admin views share the stored amount (integer USD cents).
// Match Today: an explicit overdue flag or pending before the school's day.
// Keep calendar dates as YYYY-MM-DD so the viewer's time zone can't shift them.
export function openTuition(invoices: Invoice[], today: string) {
  return invoices
    .filter(row => row.status === "pending" || row.status === "overdue")
    .map(row => {
      const due = (
        row.dueDate instanceof Date ? row.dueDate.toISOString() : row.dueDate
      ).slice(0, 10);
      if (
        !/^\d{4}-\d{2}-\d{2}$/.test(due) ||
        new Date(due + "T00:00:00Z").toISOString().slice(0, 10) !== due ||
        !Number.isSafeInteger(row.amount)
      ) {
        throw new Error("Invalid tuition entry");
      }
      return {
        id: row.id,
        studentId: row.studentId,
        name: [row.firstName, row.lastName].join(" ").trim(),
        amountCents: row.amount,
        due,
        overdue: row.status === "overdue" || due < today,
      };
    });
}
