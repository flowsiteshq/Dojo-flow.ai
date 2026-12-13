import { describe, expect, it } from "vitest";
import { activeMembership, type SchoolMembership } from "./organization";
const links: SchoolMembership[] = [{organizationId: 8,role:"staff",isPrimary:1},{organizationId: 9,role:"read_only",isPrimary:0}];
const selection=(userId:number,currentOrganizationId:number)=>"session="+encodeURIComponent(JSON.stringify({userId,currentOrganizationId}));
describe("school selection",()=>{
 it("honors a verified school and its role, not client-supplied permissions",()=>expect(activeMembership(1,selection(1,9),links)?.role).toBe("read_only"));
 it("does not silently retarget a stale or unrelated school",()=>{
  expect(activeMembership(1,selection(1,11),links)).toBeNull();
  expect(activeMembership(1,selection(2,8),links)).toBeNull();
  expect(activeMembership(1,"session=%7B",links)).toBeNull();
 });
 it("uses the primary membership, or requires a choice when ambiguous",()=>{
  expect(activeMembership(1,undefined,links)?.organizationId).toBe(8);
  expect(activeMembership(1,undefined,links.map(m=>({...m,isPrimary:0})))).toBeNull();
  expect(activeMembership(1,undefined,[])).toBeNull();
 });
});
