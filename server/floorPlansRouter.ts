import { router, protectedProcedure } from "./_core/trpc";
import { z } from "zod";
import { getDb } from "./db";
import { floorPlans, floorPlanSpots, classSessions, sessionSpotAssignments, students, locations } from "../drizzle/schema";
import { eq, and, desc, max } from "drizzle-orm";
import { getDefaultProfileForTemplate, calculateMaxCapacity, isValidPosition } from "../client/src/lib/equipmentProfiles";

/**
 * Floor Plans Router
 * Handles floor plan management, spot generation, and spot assignments
 */

// Template type enum for validation
const templateTypeSchema = z.enum(["kickboxing_bags", "yoga_grid", "karate_lines"]);

// Spot generation algorithms
function generateKickboxingSpots(
  floorPlanId: number,
  lengthFeet: number,
  widthFeet: number,
  safetySpacing: number
): Array<{
  floorPlanId: number;
  spotNumber: number;
  spotLabel: string;
  positionX: number;
  positionY: number;
  spotType: "bag" | "mat" | "rank_position";
  isAvailable: number;
}> {
  const spots: ReturnType<typeof generateStationsForLayout> = [];
  
  // Calculate how many bags fit with spacing
  // Assume each bag needs 4ft width + spacing
  const bagWidth = 4;
  const bagsPerRow = Math.floor(widthFeet / (bagWidth + safetySpacing));
  const rowSpacing = 6; // 6ft between rows
  const rows = Math.floor(lengthFeet / (rowSpacing + safetySpacing));
  
  let spotNumber = 1;
  
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < bagsPerRow; col++) {
      // Calculate position as percentage (0-100)
      const positionY = Math.floor(((row * (rowSpacing + safetySpacing)) / lengthFeet) * 100);
      const positionX = Math.floor(((col * (bagWidth + safetySpacing)) / widthFeet) * 100);
      
      spots.push({
        floorPlanId,
        spotNumber,
        spotLabel: `Bag ${spotNumber}`,
        positionX,
        positionY,
        spotType: "bag",
        isAvailable: 1,
      });
      
      spotNumber++;
    }
  }
  
  return spots;
}

function generateYogaSpots(
  floorPlanId: number,
  lengthFeet: number,
  widthFeet: number,
  safetySpacing: number
): Array<{
  floorPlanId: number;
  spotNumber: number;
  spotLabel: string;
  positionX: number;
  positionY: number;
  spotType: "bag" | "mat" | "rank_position";
  isAvailable: number;
}> {
  const spots: ReturnType<typeof generateStationsForLayout> = [];
  
  const matWidth = 3;
  const matLength = 6;
  const matsPerRow = Math.floor(widthFeet / (matWidth + safetySpacing));
  const rows = Math.floor(lengthFeet / (matLength + safetySpacing));
  
  let spotNumber = 1;
  
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < matsPerRow; col++) {
      const positionY = Math.floor(((row * (matLength + safetySpacing)) / lengthFeet) * 100);
      const positionX = Math.floor(((col * (matWidth + safetySpacing)) / widthFeet) * 100);
      
      spots.push({
        floorPlanId,
        spotNumber,
        spotLabel: `Mat ${spotNumber}`,
        positionX,
        positionY,
        spotType: "mat",
        isAvailable: 1,
      });
      
      spotNumber++;
    }
  }
  
  return spots;
}

function generateKarateSpots(
  floorPlanId: number,
  lengthFeet: number,
  widthFeet: number,
  safetySpacing: number
): Array<{
  floorPlanId: number;
  spotNumber: number;
  spotLabel: string;
  positionX: number;
  positionY: number;
  spotType: "bag" | "mat" | "rank_position";
  isAvailable: number;
}> {
  const spots: ReturnType<typeof generateStationsForLayout> = [];
  
  const positionWidth = 2.5;
  const positionsPerRow = Math.floor(widthFeet / (positionWidth + safetySpacing));
  const rows = Math.floor(lengthFeet / (positionWidth + safetySpacing));
  
  let spotNumber = 1;
  
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < positionsPerRow; col++) {
      const positionY = Math.floor(((row * (positionWidth + safetySpacing)) / lengthFeet) * 100);
      const positionX = Math.floor(((col * (positionWidth + safetySpacing)) / widthFeet) * 100);
      
      spots.push({
        floorPlanId,
        spotNumber,
        spotLabel: `Position ${spotNumber}`,
        positionX,
        positionY,
        spotType: "rank_position",
        isAvailable: 1,
      });
      
      spotNumber++;
    }
  }
  
  return spots;
}

// Floor plans have a location foreign key, not an organizationId column.
async function requireOwnedPlan(db:NonNullable<Awaited<ReturnType<typeof getDb>>>,orgId:number|null|undefined,id:number){
  if(!orgId)throw new Error("No active organization");
  const [row]=await db.select({plan:floorPlans}).from(floorPlans).innerJoin(locations,eq(floorPlans.locationId,locations.id)).where(and(eq(floorPlans.id,id),eq(locations.organizationId,orgId))).limit(1);
  if(!row)throw new Error("Floor plan not found in your organization");
  return row.plan;
}
async function ownedPlans(orgId:number|null|undefined){
 const db=await getDb();if(!db)throw new Error("Database not available");if(!orgId)return [];
 const rows=await db.select({plan:floorPlans}).from(floorPlans).innerJoin(locations,eq(floorPlans.locationId,locations.id)).where(eq(locations.organizationId,orgId));
 return rows.map(row=>row.plan);
}
function roomProfile(template:string,spacing:number){
 const base=getDefaultProfileForTemplate(template),clearance=Math.max(base.recommendedClearance,spacing||0);
 return {...base,recommendedClearance:clearance,effectiveStationDiameter:base.baseDiameter+clearance*2,effectiveStationRadius:base.baseDiameter/2+clearance};
}
function initialPositions(width:number,length:number,template:string,spacing:number,count:number){
 const profile=roomProfile(template,spacing),cap=calculateMaxCapacity(width,length,profile);
 if(count>cap.maxCapacity)throw new Error(`Room planning capacity is ${cap.maxCapacity}; reduce the initial station count.`);
 if(count===0)return [];
 const cols=Math.min(cap.maxColumns,Math.max(Math.ceil(count/cap.maxRows),Math.ceil(Math.sqrt(count*width/length)))),rows=Math.ceil(count/cols);
 const margin=profile.wallPadding+profile.effectiveStationRadius;
 const distribute=(size:number,num:number,i:number)=>{const min=Math.ceil(margin/size*100),max=Math.floor((size-margin)/size*100);return num<=1?50:Math.round(min+i*(max-min)/(num-1));};
 const positions=Array.from({length:count},(_,i)=>({x:distribute(width,cols,i%cols),y:distribute(length,rows,Math.floor(i/cols))}));
 if(positions.some((p,i)=>!isValidPosition(p.x,p.y,width,length,profile,positions,i).valid))throw new Error("The layout cannot fit at the current coordinate precision. Reduce station count or increase room dimensions.");
 return positions;
}
export const floorPlansRouter = router({
  list: protectedProcedure.query(({ctx})=>ownedPlans(ctx.currentOrganizationId)),
  getAll: protectedProcedure.query(({ctx})=>ownedPlans(ctx.currentOrganizationId)),
  getLocations: protectedProcedure.query(async ({ctx})=>{
   const db=await getDb();if(!db)throw new Error("Database not available");if(!ctx.currentOrganizationId)return [];
   return db.select({id:locations.id,name:locations.name}).from(locations).where(eq(locations.organizationId,ctx.currentOrganizationId));
  }),
  createLocation: protectedProcedure.input(z.object({name:z.string().trim().min(1).max(255)})).mutation(async ({input,ctx})=>{
   const db=await getDb();if(!db)throw new Error("Database not available");if(!ctx.currentOrganizationId)throw new Error("No active organization");
   const [result]=await db.insert(locations).values({name:input.name,organizationId:ctx.currentOrganizationId,isActive:1});
   return {id:Number(result.insertId),name:input.name};
  }),
  getById: protectedProcedure.input(z.object({id:z.number()})).query(async ({input,ctx})=>{
   const db=await getDb();if(!db)throw new Error("Database not available");
   const plan=await requireOwnedPlan(db,ctx.currentOrganizationId,input.id);
   const spots=await db.select().from(floorPlanSpots).where(eq(floorPlanSpots.floorPlanId,input.id)).orderBy(floorPlanSpots.spotNumber);
   return {...plan,spots};
  }),

  // Atomic editor save: retains existing station IDs and never regenerates saved stations.
  saveStudio: protectedProcedure.input(z.object({
    id:z.number().int().positive().optional(),roomName:z.string().trim().min(1).max(255),
    locationId:z.number().int().positive().optional(),newLocationName:z.string().trim().min(1).max(255).optional(),
    widthFeet:z.number().int().positive().max(1000),lengthFeet:z.number().int().positive().max(1000),
    safetySpacingFeet:z.number().int().min(0).max(30),templateType:templateTypeSchema,matRotation:z.enum(["horizontal","vertical"]).default("horizontal"),
    notes:z.string().max(10000).optional(),baseSpotIds:z.array(z.number().int().positive()).max(500).default([]),
    spots:z.array(z.object({id:z.number().int().positive().optional(),spotNumber:z.number().int().positive(),positionX:z.number().int().min(0).max(100).nullable(),positionY:z.number().int().min(0).max(100).nullable(),spotType:z.enum(["bag","mat","rank_position"])})).max(500),
  })).mutation(async ({input,ctx})=>{
    const db=await getDb();if(!db)throw new Error("Database not available");
    const orgId=ctx.currentOrganizationId;if(!orgId)throw new Error("No active organization");
    if(!input.locationId&&!input.newLocationName)throw new Error("Choose or name a location");
    const existingPlan=input.id?await requireOwnedPlan(db,orgId,input.id):null;
    const profile=roomProfile(input.templateType,input.safetySpacingFeet);
    const cap=calculateMaxCapacity(input.widthFeet,input.lengthFeet,profile);
    const knownIds=input.spots.flatMap(s=>s.id?[s.id]:[]);
    if(new Set(knownIds).size!==knownIds.length||new Set(input.spots.map(s=>s.spotNumber)).size!==input.spots.length)throw new Error("Duplicate station identifiers");
    if(input.spots.some(s=>(s.positionX===null)!==(s.positionY===null)))throw new Error("Station coordinates must be both set or both empty");
    return db.transaction(async tx=>{
      let locationId=input.locationId;
      if(locationId){const [site]=await tx.select({id:locations.id}).from(locations).where(and(eq(locations.id,locationId),eq(locations.organizationId,orgId))).limit(1);if(!site)throw new Error("Location not found in this organization");}
      else {const [result]=await tx.insert(locations).values({name:input.newLocationName!,organizationId:orgId,isActive:1});locationId=Number(result.insertId);}
      const existing=existingPlan?await tx.select().from(floorPlanSpots).where(eq(floorPlanSpots.floorPlanId,existingPlan.id)):[];
      const actualIds=new Set(existing.map(s=>s.id));
      if(existingPlan&&(actualIds.size!==input.baseSpotIds.length||input.baseSpotIds.some(id=>!actualIds.has(id))))throw new Error("Stations changed in another session. Reload the room before saving.");
      if(knownIds.some(id=>!actualIds.has(id)))throw new Error("A station does not belong to this room");
      if(existingPlan&&knownIds.length&&existingPlan.templateType!==input.templateType)throw new Error("Remove the existing stations before switching equipment templates");
      const newSpots=input.spots.filter(s=>!s.id);
      if((!existingPlan||input.spots.length>existing.length)&&input.spots.length>cap.maxCapacity)throw new Error(`The configured planning capacity is ${cap.maxCapacity} stations`);
      const expectedType=input.templateType==="kickboxing_bags"?"bag":input.templateType==="yoga_grid"?"mat":"rank_position";
      if(newSpots.some(s=>s.spotType!==expectedType))throw new Error("Equipment type does not match the room template");
      const coords=input.spots.filter(s=>s.positionX!==null&&s.positionY!==null);
      if(newSpots.some(s=>s.positionX===null||s.positionY===null||!isValidPosition(s.positionX!,s.positionY!,input.widthFeet,input.lengthFeet,profile,coords.map(p=>({x:p.positionX!,y:p.positionY!})),coords.indexOf(s)).valid))throw new Error("New stations must fit the modeled clearance before saving.");
      const omitted=existing.filter(s=>!knownIds.includes(s.id));
      for(const old of omitted){const [assignment]=await tx.select({id:sessionSpotAssignments.id}).from(sessionSpotAssignments).where(eq(sessionSpotAssignments.spotId,old.id)).limit(1);if(assignment)throw new Error(`Station ${old.spotNumber} has session assignments and cannot be removed.`);}
      const values={roomName:input.roomName,locationId:locationId!,widthFeet:input.widthFeet,lengthFeet:input.lengthFeet,squareFeet:input.widthFeet*input.lengthFeet,safetySpacingFeet:input.safetySpacingFeet,templateType:input.templateType,matRotation:input.matRotation,notes:input.notes||null,maxCapacity:cap.maxCapacity,bagsInstalled:input.spots.filter(s=>s.spotType==="bag").length};
      let id=existingPlan?.id;
      if(id){await tx.update(floorPlans).set(values).where(eq(floorPlans.id,id));}
      else{const [result]=await tx.insert(floorPlans).values({...values,defaultLayout:"grid"});id=Number(result.insertId);}
      for(const old of omitted)await tx.delete(floorPlanSpots).where(and(eq(floorPlanSpots.id,old.id),eq(floorPlanSpots.floorPlanId,id)));
      for(const spot of input.spots){
        if(spot.id){const saved=existing.find(s=>s.id===spot.id)!;await tx.update(floorPlanSpots).set({positionX:spot.positionX,positionY:spot.positionY,spotNumber:saved.spotNumber}).where(and(eq(floorPlanSpots.id,spot.id),eq(floorPlanSpots.floorPlanId,id)));}
        else await tx.insert(floorPlanSpots).values({floorPlanId:id,spotNumber:spot.spotNumber,spotLabel:`${spot.spotType==="bag"?"Bag":"Station"} ${spot.spotNumber}`,positionX:spot.positionX,positionY:spot.positionY,spotType:spot.spotType,isAvailable:1});
      }
      return {id,stationCount:input.spots.length};
    });
  }),

  create: protectedProcedure.input(z.object({
    roomName:z.string().trim().min(1),lengthFeet:z.number().int().positive().max(1000),widthFeet:z.number().int().positive().max(1000),
    templateType:templateTypeSchema,safetySpacing:z.number().int().min(0).max(30).default(3),locationId:z.number(),
    safetySpacingFeet:z.number().int().min(0).max(30).optional(),matRotation:z.enum(["horizontal","vertical"]).optional(),notes:z.string().optional(),initialStationCount:z.number().int().min(0).max(500).optional(),
  })).mutation(async ({input,ctx})=>{
    const db=await getDb();if(!db)throw new Error("Database not available");
    if(!ctx.currentOrganizationId)throw new Error("No active organization");
    const [loc]=await db.select({id:locations.id}).from(locations).where(and(eq(locations.id,input.locationId),eq(locations.organizationId,ctx.currentOrganizationId))).limit(1);
    if(!loc)throw new Error("Choose a location in your organization");
    const spacing=input.safetySpacingFeet??input.safetySpacing,profile=roomProfile(input.templateType,spacing);
    const cap=calculateMaxCapacity(input.widthFeet,input.lengthFeet,profile);
    let count=input.initialStationCount??Math.min(cap.maxCapacity,500);
    let positions:{x:number;y:number}[]=[];
    if(input.initialStationCount!==undefined)positions=initialPositions(input.widthFeet,input.lengthFeet,input.templateType,spacing,count);
    else {while(count>0){try{positions=initialPositions(input.widthFeet,input.lengthFeet,input.templateType,spacing,count);break;}catch{count--;}}}
    return db.transaction(async tx=>{
      const [insert]=await tx.insert(floorPlans).values({roomName:input.roomName,lengthFeet:input.lengthFeet,widthFeet:input.widthFeet,squareFeet:input.lengthFeet*input.widthFeet,templateType:input.templateType,locationId:input.locationId,safetySpacingFeet:spacing,matRotation:input.matRotation||"horizontal",notes:input.notes||null,bagsInstalled:input.templateType==="kickboxing_bags"?count:0,maxCapacity:cap.maxCapacity,defaultLayout:"grid"});
      const id=Number(insert.insertId);
      const kind=input.templateType==="kickboxing_bags"?"bag":input.templateType==="yoga_grid"?"mat":"rank_position";
      if(positions.length)await tx.insert(floorPlanSpots).values(positions.map<typeof floorPlanSpots.$inferInsert>((p,i)=>({floorPlanId:id,spotNumber:i+1,spotLabel:`${kind==="bag"?"Bag":"Station"} ${i+1}`,positionX:p.x,positionY:p.y,spotType:kind,isAvailable:1})));
      const [plan]=await tx.select().from(floorPlans).where(eq(floorPlans.id,id));
      const spots=await tx.select().from(floorPlanSpots).where(eq(floorPlanSpots.floorPlanId,id));
      return {...plan,spots};
    });
  }),

  update: protectedProcedure
    .input(
      z.object({
        id: z.number(),
        roomName: z.string().optional(),
        lengthFeet: z.number().int().positive().max(1000).optional(),
        widthFeet: z.number().int().positive().max(1000).optional(),
        templateType: templateTypeSchema.optional(),
        safetySpacingFeet:z.number().int().min(0).max(30).optional(),
        matRotation:z.enum(["horizontal","vertical"]).optional(),
        notes:z.string().nullable().optional(),
        locationId:z.number().optional(),
        bagsOnHand: z.number().optional(),
        bagsInstalled: z.number().optional(),
        defaultLayout: z.enum(['grid', 'staggered', 'perimeter', 'wall']).optional(),
      })
    )
    .mutation(async ({ input,ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      
      const current=await requireOwnedPlan(db,ctx.currentOrganizationId,input.id);
      if(input.locationId!==undefined){const [loc]=await db.select({id:locations.id}).from(locations).where(and(eq(locations.id,input.locationId),eq(locations.organizationId,ctx.currentOrganizationId!))).limit(1);if(!loc)throw new Error('Choose a location in your organization');}
      const updateData: any = {};
      if(input.locationId!==undefined)updateData.locationId=input.locationId;
      if(input.safetySpacingFeet!==undefined)updateData.safetySpacingFeet=input.safetySpacingFeet;
      if(input.matRotation!==undefined)updateData.matRotation=input.matRotation;
      if(input.notes!==undefined)updateData.notes=input.notes;
      const width=input.widthFeet??current.widthFeet,length=input.lengthFeet??current.lengthFeet;
      if(width&&length){updateData.squareFeet=width*length;updateData.maxCapacity=calculateMaxCapacity(width,length,roomProfile(input.templateType??current.templateType,input.safetySpacingFeet??current.safetySpacingFeet)).maxCapacity;}
      if (input.roomName) updateData.roomName = input.roomName;
      if (input.lengthFeet) {
        updateData.lengthFeet = input.lengthFeet;

      }
      if (input.widthFeet) {
        updateData.widthFeet = input.widthFeet;

      }
      if (input.templateType) updateData.templateType = input.templateType;
      // Inventory is not stored on this table.
      if (input.bagsInstalled !== undefined) updateData.bagsInstalled = input.bagsInstalled;
      if (input.defaultLayout !== undefined) updateData.defaultLayout = input.defaultLayout;
      
      await db.update(floorPlans).set(updateData).where(eq(floorPlans.id, input.id));
      
      // If bags were updated, regenerate stations
      if (input.bagsInstalled !== undefined && input.bagsInstalled > 0) {
        const [plan] = await db.select().from(floorPlans).where(eq(floorPlans.id, input.id));
        
        // Delete existing spots
        await db.delete(floorPlanSpots).where(eq(floorPlanSpots.floorPlanId, input.id));
        
        // Generate new spots
        const spots = generateStationsForLayout(
          input.id,
          input.bagsInstalled,
          input.defaultLayout || 'grid',
          plan.lengthFeet || 40,
          plan.widthFeet || 30
        );
        
        if (spots.length > 0) {
          await db.insert(floorPlanSpots).values(spots);
        }
      }
      
      const [updated] = await db.select().from(floorPlans).where(eq(floorPlans.id, input.id));
      return updated;
    }),

  delete: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input,ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      
      await requireOwnedPlan(db,ctx.currentOrganizationId,input.id);
      await db.transaction(async tx=>{const spots=await tx.select({id:floorPlanSpots.id}).from(floorPlanSpots).where(eq(floorPlanSpots.floorPlanId,input.id));for(const spot of spots){const [assignment]=await tx.select({id:sessionSpotAssignments.id}).from(sessionSpotAssignments).where(eq(sessionSpotAssignments.spotId,spot.id)).limit(1);if(assignment)throw new Error('This room has session assignments and cannot be deleted.');}await tx.delete(floorPlanSpots).where(eq(floorPlanSpots.floorPlanId,input.id));await tx.delete(floorPlans).where(eq(floorPlans.id,input.id));});
      
      return { success: true };
    }),

  // Get spots for a floor plan
  getSpots: protectedProcedure
    .input(z.object({ floorPlanId: z.number() }))
    .query(async ({ input,ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      await requireOwnedPlan(db,ctx.currentOrganizationId,input.floorPlanId);
      return db
        .select()
        .from(floorPlanSpots)
        .where(eq(floorPlanSpots.floorPlanId, input.floorPlanId));
    }),

  // Update a single spot position
  updateSpotPosition: protectedProcedure
    .input(
      z.object({
        spotId: z.number(),
        positionX: z.number().min(0).max(100),
        positionY: z.number().min(0).max(100),
      })
    )
    .mutation(async ({ input,ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      
      const [spot]=await db.select({floorPlanId:floorPlanSpots.floorPlanId}).from(floorPlanSpots).where(eq(floorPlanSpots.id,input.spotId)).limit(1);
      if(!spot)throw new Error("Station not found");
      await requireOwnedPlan(db,ctx.currentOrganizationId,spot.floorPlanId);
      await db
        .update(floorPlanSpots)
        .set({
          positionX: Math.round(input.positionX),
          positionY: Math.round(input.positionY),
        })
        .where(eq(floorPlanSpots.id, input.spotId));
      
      return { success: true };
    }),

  // Batch update spot positions (for layout presets)
  batchUpdateSpots: protectedProcedure
    .input(
      z.object({
        floorPlanId: z.number(),
        spots: z.array(
          z.object({
            spotId: z.number(),
            positionX: z.number().min(0).max(100),
            positionY: z.number().min(0).max(100),
          })
        ),
      })
    )
    .mutation(async ({ input,ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      await requireOwnedPlan(db,ctx.currentOrganizationId,input.floorPlanId);
      const existing=await db.select({id:floorPlanSpots.id}).from(floorPlanSpots).where(eq(floorPlanSpots.floorPlanId,input.floorPlanId));
      const ids=new Set(existing.map(s=>s.id));if(input.spots.some(s=>!ids.has(s.spotId))||new Set(input.spots.map(s=>s.spotId)).size!==input.spots.length)throw new Error("Invalid station list");
      await db.transaction(async tx=>{for(const spot of input.spots)await tx.update(floorPlanSpots).set({positionX:Math.round(spot.positionX),positionY:Math.round(spot.positionY)}).where(and(eq(floorPlanSpots.id,spot.spotId),eq(floorPlanSpots.floorPlanId,input.floorPlanId)));});
      return { success: true, updatedCount: input.spots.length };
    }),

  addSpot: protectedProcedure.input(z.object({floorPlanId:z.number(),positionX:z.number().int().min(0).max(100),positionY:z.number().int().min(0).max(100)})).mutation(async ({input,ctx})=>{
    const db=await getDb();if(!db)throw new Error("Database not available");
    const plan=await requireOwnedPlan(db,ctx.currentOrganizationId,input.floorPlanId);
    if(!plan.widthFeet||!plan.lengthFeet)throw new Error("Room dimensions required");
    const profile=roomProfile(plan.templateType,plan.safetySpacingFeet);
    return db.transaction(async tx=>{
      const spots=await tx.select().from(floorPlanSpots).where(eq(floorPlanSpots.floorPlanId,plan.id));
      if(spots.length>=calculateMaxCapacity(plan.widthFeet!,plan.lengthFeet!,profile).maxCapacity)throw new Error("Room has reached its configured planning capacity");
      const coords=spots.filter(s=>s.positionX!==null&&s.positionY!==null).map(s=>({x:s.positionX!,y:s.positionY!}));
      if(!isValidPosition(input.positionX,input.positionY,plan.widthFeet!,plan.lengthFeet!,profile,coords).valid)throw new Error("Station position does not meet the modeled clearance");
      const next=Math.max(0,...spots.map(s=>s.spotNumber))+1,kind=plan.templateType==="kickboxing_bags"?"bag":plan.templateType==="yoga_grid"?"mat":"rank_position";
      await tx.insert(floorPlanSpots).values({floorPlanId:plan.id,spotNumber:next,spotLabel:`${kind==="bag"?"Bag":"Station"} ${next}`,positionX:input.positionX,positionY:input.positionY,spotType:kind,isAvailable:1});
      if(kind==="bag")await tx.update(floorPlans).set({bagsInstalled:spots.length+1}).where(eq(floorPlans.id,plan.id));
      return {success:true};
    });
  }),
  removeSpot: protectedProcedure.input(z.object({floorPlanId:z.number(),spotId:z.number()})).mutation(async ({input,ctx})=>{
    const db=await getDb();if(!db)throw new Error("Database not available");const plan=await requireOwnedPlan(db,ctx.currentOrganizationId,input.floorPlanId);
    const [spot]=await db.select().from(floorPlanSpots).where(and(eq(floorPlanSpots.floorPlanId,plan.id),eq(floorPlanSpots.id,input.spotId))).limit(1);
    if(!spot)throw new Error("Station not found");
    const [assignment]=await db.select({id:sessionSpotAssignments.id}).from(sessionSpotAssignments).where(eq(sessionSpotAssignments.spotId,spot.id)).limit(1);
    if(assignment)throw new Error("This station has session assignments; it cannot be removed without reviewing them.");
    await db.transaction(async tx=>{await tx.delete(floorPlanSpots).where(and(eq(floorPlanSpots.id,spot.id),eq(floorPlanSpots.floorPlanId,plan.id)));if(plan.templateType==="kickboxing_bags"){const remaining=await tx.select({id:floorPlanSpots.id}).from(floorPlanSpots).where(eq(floorPlanSpots.floorPlanId,plan.id));await tx.update(floorPlans).set({bagsInstalled:remaining.length}).where(eq(floorPlans.id,plan.id));}});
    return {success:true};
  }),

  // Get student assignments for a session
  getSessionAssignments: protectedProcedure
    .input(z.object({ sessionId: z.number() }))
    .query(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      return db
        .select()
        .from(sessionSpotAssignments)
        .where(eq(sessionSpotAssignments.sessionId, input.sessionId));
    }),

  // Assign student to spot
  assignStudentToSpot: protectedProcedure
    .input(
      z.object({
        sessionId: z.number(),
        studentId: z.number(),
        spotId: z.number(),
      })
    )
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      
      await db.insert(sessionSpotAssignments).values({
        sessionId: input.sessionId,
        studentId: input.studentId,
        spotId: input.spotId,
        assignmentMethod: "manual",
      });
      
      return { success: true };
    }),

  // Swap students between spots
  swapStudents: protectedProcedure
    .input(
      z.object({
        sessionId: z.number(),
        student1Id: z.number(),
        student2Id: z.number(),
      })
    )
    .mutation(async ({ input }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");
      // Get both assignments
      const [assignment1] = await db
        .select()
        .from(sessionSpotAssignments)
        .where(
          and(
            eq(sessionSpotAssignments.sessionId, input.sessionId),
            eq(sessionSpotAssignments.studentId, input.student1Id)
          )
        );
      
      const [assignment2] = await db
        .select()
        .from(sessionSpotAssignments)
        .where(
          and(
            eq(sessionSpotAssignments.sessionId, input.sessionId),
            eq(sessionSpotAssignments.studentId, input.student2Id)
          )
        );
      
      if (!assignment1 || !assignment2) {
        throw new Error("One or both assignments not found");
      }
      
      // Swap spots
      await db
        .update(sessionSpotAssignments)
        .set({ spotId: assignment2.spotId, assignmentMethod: "manual" })
        .where(eq(sessionSpotAssignments.id, assignment1.id));
      
      await db
        .update(sessionSpotAssignments)
        .set({ spotId: assignment1.spotId, assignmentMethod: "manual" })
        .where(eq(sessionSpotAssignments.id, assignment2.id));
      
      return { success: true };
    }),

  // Generate stations based on equipment setup
  generateStations: protectedProcedure
    .input(
      z.object({
        floorPlanId: z.number(),
        bagsInstalled: z.number().min(1),
        layout: z.enum(["grid", "staggered", "perimeter", "wall"]),
      })
    )
    .mutation(async ({ input,ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      await requireOwnedPlan(db,ctx.currentOrganizationId,input.floorPlanId);
      // Get the floor plan to access dimensions
      const [plan] = await db
        .select()
        .from(floorPlans)
        .where(eq(floorPlans.id, input.floorPlanId));

      if (!plan) throw new Error("Floor plan not found");

      // Delete existing spots for this floor plan
      await db.delete(floorPlanSpots).where(eq(floorPlanSpots.floorPlanId, input.floorPlanId));

      // Generate new spots based on layout
      const spots = generateStationsForLayout(
        input.floorPlanId,
        input.bagsInstalled,
        input.layout,
        plan.lengthFeet || 50,
        plan.widthFeet || 30
      );

      // Insert new spots
      if (spots.length > 0) {
        await db.insert(floorPlanSpots).values(spots);
      }

      // Update floor plan with bagsInstalled and defaultLayout
      await db
        .update(floorPlans)
        .set({
          bagsInstalled: input.bagsInstalled,
          defaultLayout: input.layout,
        })
        .where(eq(floorPlans.id, input.floorPlanId));

      return { success: true, generatedCount: spots.length };
    }),

  // Update background image for floor plan
  updateBackgroundImage: protectedProcedure
    .input(
      z.object({
        floorPlanId: z.number(),
        backgroundImageUrl: z.string().nullable(),
        backgroundOpacity: z.number().min(0).max(100).optional(),
      })
    )
    .mutation(async ({ input,ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      await requireOwnedPlan(db,ctx.currentOrganizationId,input.floorPlanId);
      const updateData: any = {
        backgroundImageUrl: input.backgroundImageUrl,
      };
      
      if (input.backgroundOpacity !== undefined) {
        updateData.backgroundOpacity = input.backgroundOpacity;
      }

      await db
        .update(floorPlans)
        .set(updateData)
        .where(eq(floorPlans.id, input.floorPlanId));

      const [updated] = await db
        .select()
        .from(floorPlans)
        .where(eq(floorPlans.id, input.floorPlanId));

      return updated;
    }),

  // Update background opacity only
  updateBackgroundOpacity: protectedProcedure
    .input(
      z.object({
        floorPlanId: z.number(),
        backgroundOpacity: z.number().min(0).max(100),
      })
    )
    .mutation(async ({ input,ctx }) => {
      const db = await getDb();
      if (!db) throw new Error("Database not available");

      await requireOwnedPlan(db,ctx.currentOrganizationId,input.floorPlanId);
      await db
        .update(floorPlans)
        .set({ backgroundOpacity: input.backgroundOpacity })
        .where(eq(floorPlans.id, input.floorPlanId));

      return { success: true };
    }),
});

// Helper function to generate stations based on layout
function generateStationsForLayout(
  floorPlanId: number,
  count: number,
  layout: "grid" | "staggered" | "perimeter" | "wall",
  lengthFeet: number,
  widthFeet: number
): Array<{
  floorPlanId: number;
  spotNumber: number;
  spotLabel: string;
  positionX: number;
  positionY: number;
  spotType: "bag" | "mat" | "rank_position";
  isAvailable: number;
}> {
  const spots: ReturnType<typeof generateStationsForLayout> = [];
  const padding = 10; // 10% padding from walls
  const usableWidth = 100 - 2 * padding;
  const usableLength = 100 - 2 * padding - 10; // Extra space for stage

  if (layout === "grid") {
    // Grid layout: arrange in rows and columns
    const cols = Math.ceil(Math.sqrt(count));
    const rows = Math.ceil(count / cols);
    const cellWidth = usableWidth / cols;
    const cellHeight = usableLength / rows;

    for (let i = 0; i < count; i++) {
      const row = Math.floor(i / cols);
      const col = i % cols;
      spots.push({
        floorPlanId,
        spotNumber: i + 1,
        spotLabel: `Bag ${i + 1}`,
        positionX: Math.round(padding + col * cellWidth + cellWidth / 2),
        positionY: Math.round(padding + 10 + row * cellHeight + cellHeight / 2),
        spotType: "bag",
        isAvailable: 1,
      });
    }
  } else if (layout === "staggered") {
    // Staggered: offset every other row
    const cols = Math.ceil(Math.sqrt(count));
    const rows = Math.ceil(count / cols);
    const cellWidth = usableWidth / cols;
    const cellHeight = usableLength / rows;

    for (let i = 0; i < count; i++) {
      const row = Math.floor(i / cols);
      const col = i % cols;
      const offsetX = row % 2 === 1 ? cellWidth / 2 : 0;
      spots.push({
        floorPlanId,
        spotNumber: i + 1,
        spotLabel: `Bag ${i + 1}`,
        positionX: Math.round(padding + offsetX + col * cellWidth + cellWidth / 2),
        positionY: Math.round(padding + 10 + row * cellHeight + cellHeight / 2),
        spotType: "bag",
        isAvailable: 1,
      });
    }
  } else if (layout === "perimeter") {
    // Perimeter: arrange around the walls
    const perimeter = 2 * (usableWidth + usableLength);
    const spacing = perimeter / count;
    let distance = 0;

    for (let i = 0; i < count; i++) {
      let x, y;
      const pos = (i * spacing) % perimeter;

      if (pos < usableWidth) {
        // Top wall
        x = padding + pos;
        y = padding + 10;
      } else if (pos < usableWidth + usableLength) {
        // Right wall
        x = padding + usableWidth;
        y = padding + 10 + (pos - usableWidth);
      } else if (pos < 2 * usableWidth + usableLength) {
        // Bottom wall
        x = padding + usableWidth - (pos - usableWidth - usableLength);
        y = padding + 10 + usableLength;
      } else {
        // Left wall
        x = padding;
        y = padding + 10 + usableLength - (pos - 2 * usableWidth - usableLength);
      }

      spots.push({
        floorPlanId,
        spotNumber: i + 1,
        spotLabel: `Bag ${i + 1}`,
        positionX: Math.round(x),
        positionY: Math.round(y),
        spotType: "bag",
        isAvailable: 1,
      });
    }
  } else if (layout === "wall") {
    // Bag Wall: single row at front
    const spacing = usableWidth / count;
    for (let i = 0; i < count; i++) {
      spots.push({
        floorPlanId,
        spotNumber: i + 1,
        spotLabel: `Bag ${i + 1}`,
        positionX: Math.round(padding + (i + 0.5) * spacing),
        positionY: Math.round(padding + 15),
        spotType: "bag",
        isAvailable: 1,
      });
    }
  }

  return spots;
}
