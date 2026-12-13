import { describe, expect, it } from "vitest";
import { buildOrbit, getOrbitStatus, clampZoom, engagementProfile, satelliteTypes, focusCamera, orbitFit, positionNode, nodeClock, ORBIT_TIME_SCALE, focusedParticleGeometry, MAX_ORBIT_ZOOM } from "./leadOrbitModel";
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
 it("uses real activity counts and never invents engagement for ordinary leads",()=>{
  const lead={id:42,status:"contact_made",engagementCounts:[{type:"call" as const,count:3},{type:"email" as const,count:2}]};
  expect(engagementProfile(lead)).toEqual({engagements:lead.engagementCounts,demoEngagements:false});
  expect(engagementProfile({id:42,status:"contact_made"}).engagements).toEqual([]);
 });
 it("only displays sample activity on explicitly tagged test leads",()=>{
  const demo={id:42,status:"enrolled",source:"Fictitious - Lead Orbit Test",notes:"DF_ORBIT_TEST_20261213: FICTIONAL"};
  expect(engagementProfile(demo).demoEngagements).toBe(true);
  expect(engagementProfile(demo).engagements.reduce((sum,e)=>sum+e.count,0)).toBeGreaterThan(0);
  expect(engagementProfile({...demo,status:"new_lead"}).engagements).toEqual([]);
  expect(engagementProfile({...demo,engagementCounts:[{type:"sms",count:1}]}).demoEngagements).toBe(false);
 });
 it("distributes satellites among channels and caps crowded orbits",()=>{
  expect(satelliteTypes([{type:"call",count:30},{type:"email",count:2}],4)).toEqual(["call","email","call","email"]);
  expect(satelliteTypes([{type:"sms",count:100}],8)).toHaveLength(8);
 });
 it("centers the selected lead at the target zoom across screen sizes",()=>{
  const model=buildOrbit([{id:1,status:"contact_made"}]);
  const node=model.nodes[0],seconds=15;
  for(const [w,h,inset] of [[1440,720,250],[375,480,0]]){
   const camera=focusCamera(node,seconds,w,h,model.extent,inset);
   const scale=orbitFit(w,h,model.extent,inset)*camera.zoom;
   const point=positionNode(node,seconds,(w-inset)/2+camera.panX,h/2+camera.panY,scale);
   expect(point.x).toBeCloseTo((w-inset)/2);
   expect(point.y).toBeCloseTo(h/2);
  }
 });
 it("freezes only the focused node and resumes without jumping",()=>{
  const clocks=new Map<number,number>();
  const focus={id:7,seconds:10};
  expect(nodeClock(7,50,focus,clocks)).toBe(10);
  expect(nodeClock(9,50,focus,clocks)).toBe(50);
  clocks.set(7,focus.seconds-50);
  expect(nodeClock(7,50,null,clocks)).toBe(10);
  expect(nodeClock(7,51,null,clocks)).toBe(11);
  expect(ORBIT_TIME_SCALE).toBeLessThan(.5);
 });
 it("allows deep zoom and enlarges focused particles and their satellite orbits",()=>{
  expect(clampZoom(8*1.25)).toBe(10);
  expect(clampZoom(100)).toBe(64);
  const close=focusedParticleGeometry(8,1190,720);
  const deep=focusedParticleGeometry(64,1190,720);
  expect(deep.radius).toBeGreaterThan(close.radius*2);
  expect(deep.moonRadius).toBeGreaterThan(close.moonRadius*2);
  expect(deep.orbitRadius).toBeGreaterThan(close.orbitRadius*3);
  const mobile=focusedParticleGeometry(64,375,480);
  expect(mobile.orbitRadius+mobile.ringGap+mobile.moonRadius).toBeLessThan(375/2);
 });
 it("renders an empty state without invented leads and bounds camera zoom",()=>{
  expect(buildOrbit([]).nodes).toHaveLength(0);
  expect(clampZoom(100)).toBe(MAX_ORBIT_ZOOM);
  expect(clampZoom(.01)).toBe(.65);
 });
});
