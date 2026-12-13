// Deterministic, read-only answers for the front desk. No LLM or credit consumption.
export type Brief={total_students:number;active_students:number;total_leads:number;monthly_revenue:number;
  new_leads:number;trials_scheduled:number;todays_attendance:number;alerts:{type:string;count:number}[];
  todays_classes:{name:string;time:string;enrolled:number}[]}
export function schoolBrief(message:string,d:Brief){
  if(/\b(send|create|change|delete|remove|email|text|book|cancel|refund|update|charge|enroll|register|call)\b/i.test(message))
    return 'No action taken. Open the relevant tool from Search to review and confirm the change yourself.';
  if(/\b(class|classes|schedule|agenda|lessons?)\b/i.test(message))
    return d.todays_classes.length?'Today’s schedule:\n'+d.todays_classes.map(c=>[c.time,c.name,c.enrolled+' enrolled'].join(' · ')).join('\n'):'No classes are scheduled today. Open Classes to see the week.';
  if(/absen|retention|inactive|risk|churn/i.test(message)){
    const n=d.alerts.find(a=>a.type==='at_risk_students')?.count||0
    return n+' active students have no attendance in the last 14 days. Open Today → 14+ days absent to review the roster.'
  }
  if(/revenue|billing|tuition|payment|past due|overdue/i.test(message))return 'Paid tuition this month: '+new Intl.NumberFormat('en-US',{currency:'USD',style:'currency'}).format(d.monthly_revenue)+'. Open Billing to review overdue invoices.';
  if(/leads?|trials?|inquir|prospect/i.test(message))return d.total_leads+' leads, '+d.new_leads+' new today, '+d.trials_scheduled+' trials scheduled. Sample orbit records are excluded.';
  if(/students?|members?|attendance|check.?in/i.test(message))return d.active_students+' active students out of '+d.total_students+' on the roster. '+d.todays_attendance+' class attendances recorded today.';
  return 'School summary: '+d.active_students+' active students, '+d.todays_classes.length+' classes today, '+d.new_leads+' new leads. Free-form AI is offline. Ask about today’s classes, attendance, leads or tuition, or use Search to find a name.';
}
