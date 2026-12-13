import {describe,it,expect} from "vitest";
import {fitRoom,reviewLayout,generatePreset,pointerToRoom,findOpenStation,type Room,type Spot} from "./floorWorkspaceModel";
const room:Room={id:1,roomName:"Demo",widthFeet:30,lengthFeet:40,squareFeet:1200,templateType:"kickboxing_bags",safetySpacingFeet:3,spots:[]};
const spots:Spot[]=Array.from({length:16},(_,i)=>({id:i+10,spotNumber:i+1,spotLabel:"Bag "+(i+1),positionX:(i%4)*30,positionY:Math.floor(i/4)*25,spotType:"bag"}));
describe("Floor workspace geometry",()=>{
 it("fits the true aspect ratio into the viewport",()=>{const f=fitRoom(1000,520,30,40);expect(f.width/f.height).toBeCloseTo(.75);expect(f.height).toBeLessThan(520);});
 it("maps pointer movement to the actual transformed room",()=>{expect(pointerToRoom(250,250,{left:100,top:100,width:300,height:300})).toEqual({x:50,y:50});});
 it("flags 16 stations in a 12-station planning estimate without dropping any",()=>{const review=reviewLayout(room,spots);expect(review.capacity?.maxCapacity).toBe(12);expect(review.invalid.size).toBeGreaterThan(0);expect(generatePreset(room,spots,"grid").positions).toBeNull();expect(spots).toHaveLength(16);});
 it("keeps every original station ID when previewing a valid grid",()=>{const bigger={...room,widthFeet:45,lengthFeet:50};const selected=spots.slice(0,6);const result=generatePreset(bigger,selected,"grid");expect(result.positions?.map(p=>p.id)).toEqual(selected.map(p=>p.id));expect(reviewLayout(bigger,result.positions||[]).invalid.size).toBe(0);expect(findOpenStation(bigger,[])).not.toBeNull();});
});
