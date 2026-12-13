import { describe, expect, it } from "vitest";
import { buildOrbit, getOrbitStatus, clampZoom } from "./leadOrbitModel";
describe("Lead Orbit",()=>{
 it("maps real CRM stages to captured, engaged and cold",()=>{
  expect(getOrbitStatus("enrolled")).toBe("captured");
  for(const stage of ["attempting_contact","contact_made","intro_scheduled","offer_presented","nurture"])expect(getOrbitStatus(stage)).toBe("engaged");
  for(const stage of ["new_lead","lost_winback"])expect(getOrbitStatus(stage)).toBe("cold");
 });
 it("keeps every record in a distinct particle and cold leads outside the boundary",()=>{
  const model=buildOrbit(Array.from({length:1000},(_,i)=>({id:i+1,status:i%3===0?"enrolled":i%3===1?"contact_made":"lost_winback"})));
  expect(model.nodes).toHaveLength(1000);
  expect(new Set(model.nodes.map(n=>n.lead.id)).size).toBe(1000);
  expect(model.nodes.filter(n=>n.status==="cold").every(n=>n.radius>model.boundary)).toBe(true);
  expect(model.nodes.filter(n=>n.status==="engaged").every(n=>n.radius<model.boundary)).toBe(true);
 });
 it("renders an empty state without invented leads and bounds camera zoom",()=>{
  expect(buildOrbit([]).nodes).toHaveLength(0);
  expect(clampZoom(100)).toBe(8);
  expect(clampZoom(.01)).toBe(.65);
 });
});
