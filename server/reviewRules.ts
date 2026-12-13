export function evaluateRank(rows:{status:string;isQualified:number;classDate:string}[],
 rules:{classesRequired:number;attendanceRequired:number;lastPromotionDate:string|null}|null) {
  if (!rules || rules.classesRequired < 1 || rules.attendanceRequired < 0 || rules.attendanceRequired > 100) return null;
  let attended=0, missed=0, qualified=0;
  for(const r of rows) {
    if (rules.lastPromotionDate && r.classDate <= rules.lastPromotionDate) continue;
    if (r.status === "missed") missed++;
    if (r.status === "attended") { attended++; if(r.isQualified === 1) qualified++; }
  }
  const rate=attended+missed ? 100*attended/(attended+missed) : null;
  return {qualified,rate:rate===null?null:Math.floor(rate),eligible:qualified>=rules.classesRequired && rate!==null && rate>=rules.attendanceRequired};
}
