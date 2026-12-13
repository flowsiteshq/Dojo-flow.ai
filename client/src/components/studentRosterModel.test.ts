import {describe,it,expect} from "vitest";
import {birthAge,studentCoords,activityShare,beltTone,studentDate} from "./studentRosterModel";
describe("Student roster data",()=>{
 it("calculates age by birthday, without UTC date drift or invented values",()=>{
  const now=new Date(2026,11,13,12);
  expect(birthAge("2010-12-13 00:00:00",now)).toBe(16);
  expect(birthAge("2010-12-14",now)).toBe(15);
  expect(birthAge(null,now)).toBeNull();
  expect(birthAge("2027-01-01",now)).toBeNull();
  expect(birthAge("2010-02-30",now)).toBeNull();
 });
 it("preserves calendar dates across browser time zones",()=>{
  expect(studentDate("2026-12-13")).toBe("Dec 13, 2026");
 });
 it("only maps valid recorded coordinates",()=>{
  const base={id:1,firstName:"Test",lastName:"Student"};
  expect(studentCoords(base)).toBeNull();
  expect(studentCoords({...base,latitude:"",longitude:"-95"})).toBeNull();
  expect(studentCoords({...base,latitude:"100",longitude:"-95"})).toBeNull();
  expect(studentCoords({...base,latitude:"29.78",longitude:"-95.4"})).toEqual([29.78,-95.4]);
 });
 it("shows no membership ratio for an empty roster and no default belt",()=>{
  expect(activityShare(0,0)).toBeNull();expect(activityShare(9,10)).toBe(90);expect(beltTone(null)).toBe("unknown");expect(beltTone("Blue Belt")).toBe("blue");
 });
});
