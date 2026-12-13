import {it,expect} from 'vitest';
import {evaluateRank} from './reviewRules';
const rules={classesRequired:2,attendanceRequired:80,lastPromotionDate:'2026-10-30'};
const a={status:"attended",isQualified:1,classDate:'2026-11-02'};
it("never recommends based on missing rules or empty attendance",()=>{
 expect(evaluateRank([a],null)).toBeNull();
 expect(evaluateRank([],rules)).toEqual({qualified:0,rate:null,eligible:false});
});
it("counts qualified sessions since promotion, excludes excused and future sessions",()=>{
 expect(evaluateRank([{...a,classDate:'2026-10-01'},a,{...a,isQualified:0},{...a,status:"excused"},{...a,status:"upcoming"}],rules)).toEqual({qualified:1,rate:100,eligible:false});
});
it("honors both thresholds and counts missed classes",()=>{
 const missed={...a,status:'missed'};
 expect(evaluateRank([a,a,missed],rules)?.eligible).toBe(false);
 expect(evaluateRank([a,a,a,a,missed],rules)).toEqual({qualified:4,rate:80,eligible:true});
});
