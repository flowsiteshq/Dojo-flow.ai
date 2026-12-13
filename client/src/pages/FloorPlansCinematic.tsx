import {useEffect,useState} from "react";
import {AlertCircle,ArrowLeft,RotateCcw} from "lucide-react";
import ManagementLayout from "@/components/ManagementLayout";
import {useTheme} from "@/contexts/ThemeContext";
import {trpc} from "@/lib/trpc";
import {toast} from "sonner";
import FloorStudioWorkspace from "@/components/FloorStudioWorkspace";
import {CinematicFloorPlanner} from "@/components/CinematicFloorPlanner";
import {createDraft,fromSaved,type StudioDraft} from "@/components/floorStudioModel";

function FloorPlansContent(){
 const {theme}=useTheme(),utils=trpc.useUtils();
 const plans=trpc.floorPlans.getAll.useQuery(),locations=trpc.floorPlans.getLocations.useQuery();
 const [selectedId,setSelectedId]=useState<number|null|undefined>(undefined),[newCounter,setNewCounter]=useState(0),[preview,setPreview]=useState(false);
 const all=plans.data||[],sites=locations.data||[];
 useEffect(()=>{if(plans.isSuccess&&selectedId===undefined)setSelectedId(all[0]?.id??null);},[plans.isSuccess,plans.data,selectedId]);
 const detail=trpc.floorPlans.getById.useQuery({id:selectedId||0},{enabled:!!selectedId});
 const save=trpc.floorPlans.saveStudio.useMutation(),remove=trpc.floorPlans.delete.useMutation();
 const newRoom=()=>{setPreview(false);setSelectedId(null);setNewCounter(v=>v+1);};
 const loadRoom=(id:number)=>{setPreview(false);setSelectedId(id);};
 const saveRoom=async(draft:StudioDraft,base:StudioDraft|null)=>{
  const result=await save.mutateAsync({id:draft.id>0?draft.id:undefined,roomName:draft.roomName.trim(),locationId:draft.locationId??undefined,newLocationName:draft.locationId?undefined:draft.newLocationName.trim(),widthFeet:draft.widthFeet!,lengthFeet:draft.lengthFeet!,safetySpacingFeet:draft.safetySpacingFeet,templateType:draft.templateType,matRotation:draft.matRotation,notes:draft.notes,baseSpotIds:base?.spots.filter(s=>s.id>0).map(s=>s.id)||[],spots:draft.spots.map(s=>({id:s.id>0?s.id:undefined,spotNumber:s.spotNumber,positionX:s.positionX,positionY:s.positionY,spotType:s.spotType}))});
  await Promise.all([utils.floorPlans.getAll.invalidate(),utils.floorPlans.getLocations.invalidate(),utils.floorPlans.getById.invalidate({id:result.id})]);
  try {const updated=await utils.floorPlans.getById.fetch({id:result.id});setSelectedId(result.id);toast.success("Room saved");return fromSaved(updated);}
  catch {toast.success("Room saved. Refreshing saved room…");setSelectedId(result.id);return {...draft,id:result.id};}
 };
 const deleteRoom=async(id:number)=>{await remove.mutateAsync({id});newRoom();await utils.floorPlans.getAll.invalidate();toast.success("Room deleted");};
 const retry=()=>{void plans.refetch();void locations.refetch();if(selectedId)void detail.refetch();};
 if(plans.isError||locations.isError||(selectedId&&detail.isError))return <section className="fs-studio" data-studio-theme={theme}><div className="fs-loading" role="alert"><AlertCircle size={32}/><h2>Unable to load room records</h2><p>Your saved plans have not been changed.</p><button className="fs-secondary" onClick={retry}><RotateCcw size={16}/> Retry</button></div></section>;
 if(plans.isLoading||locations.isLoading||selectedId===undefined||(selectedId&&(!detail.data||detail.data.id!==selectedId)))return <section className="fs-studio" data-studio-theme={theme}><div className="fs-loading" role="status"><span className="fs-spinner"/>Loading Floor Studio…</div></section>;
 if(preview&&selectedId&&detail.data)return <div style={{padding:18}}><button type="button" className="fs-secondary" onClick={()=>setPreview(false)}><ArrowLeft size={16}/> Back to Floor Studio</button><CinematicFloorPlanner floorPlan={detail.data} theme={theme} initialMode="kiosk" showModeSwitch/></div>;
 return <FloorStudioWorkspace key={selectedId??"new-"+newCounter} theme={theme} initialDraft={selectedId&&detail.data?fromSaved(detail.data):createDraft(sites.length===1?sites[0].id:null)} plans={all} locations={sites} onLoadRoom={loadRoom} onNewRoom={newRoom} onSave={saveRoom} onDeleteRoom={deleteRoom} onPreview={selectedId?()=>setPreview(true):undefined}/>;
}
export default function FloorPlansCinematic(){return <ManagementLayout><FloorPlansContent/></ManagementLayout>;}
