import {describe,it,expect} from "vitest";
import {parseClassDays,readClassTimes,buildWeeklyPlan,scheduleStats} from "./classScheduleModel";
describe("Class workspace schedule model",()=>{
 it("normalizes camel-case, JSON, comma and slash separated weekday fields",()=>{
  expect(parseClassDays('["Monday","Wednesday","Monday"]')).toEqual(["Mon","Wed"]);
  expect(parseClassDays("Tue/Thu, Sat")).toEqual(["Tue","Thu","Sat"]);
 });
 it("prefers stored times and parses legacy AM/PM ranges",()=>{
  expect(readClassTimes({id:1,name:"Test",time:"4:30 PM – 5:15 PM"})).toEqual({start:"16:30",end:"17:15"});
  expect(readClassTimes({id:1,name:"Test",startTime:"07:30",endTime:"08:15",time:"6:00 PM - 7:00 PM"})).toEqual({start:"07:30",end:"08:15"});
 });
 it("groups multiple weekdays while preserving non-weekly and missing schedules",()=>{
  const d=[{id:1,name:"Morning class",dayOfWeek:"Mon, Wed",startTime:"08:00",endTime:"09:00"},{id:2,name:"Evening class",schedule:"Wed",time:"6:00 PM - 6:45 PM"},{id:3,name:"Monthly",dayOfWeek:"Mon",startTime:"09:00",recurringPattern:"monthly"},{id:4,name:"No time",dayOfWeek:"Sat"}];
  const plan=buildWeeklyPlan(d);
  expect(plan.slots["Mon:morning"]).toHaveLength(1);expect(plan.slots["Wed:morning"]).toHaveLength(1);expect(plan.slots["Wed:evening"]).toHaveLength(1);expect(plan.unplaced).toHaveLength(2);
 });
 it("clears metrics after the last class is removed and counts enrollments rather than unique members",()=>{
  expect(scheduleStats([])).toEqual({total:0,enrollments:0,average:0,capacityPercent:null});
  expect(scheduleStats([{id:1,name:"A",enrolled:5,capacity:10},{id:2,name:"B",enrolled:8,capacity:10}])).toEqual({total:2,enrollments:13,average:7,capacityPercent:65});
 });
});
