import { useNavigate,useSearchParams } from "react-router-dom";
import { useState,useEffect,useMemo } from "react";
import { trpc } from "@/lib/trpc";
import { useTheme } from "@/contexts/ThemeContext";
import { useOptionalKaiTutorial } from "@/contexts/KaiTutorialContext";
import ManagementLayout from "@/components/ManagementLayout";
import StudentRosterWorkspace from "@/components/StudentRosterWorkspace";
import { birthAge,fullName,type RosterStudent } from "@/components/studentRosterModel";
import { StudentNotesDrawer } from "@/components/StudentNotesDrawer";
import { Dialog,DialogContent,DialogDescription,DialogHeader,DialogTitle,DialogFooter } from "@/components/ui/dialog";
import { AlertDialog,AlertDialogAction,AlertDialogCancel,AlertDialogContent,AlertDialogDescription,AlertDialogFooter,AlertDialogHeader,AlertDialogTitle } from "@/components/ui/alert-dialog";
import { toast } from "sonner";

const blankStudent={firstName:"",lastName:"",email:"",phone:"",dateOfBirth:"",beltRank:"",program:"",status:"Active"};
const PAGE_SIZE=20;

function StudentsElevatedContent(){
 const {theme}=useTheme(),navigate=useNavigate(),tutorial=useOptionalKaiTutorial(),[searchParams]=useSearchParams();
 const [search,setSearch]=useState(""),[status,setStatus]=useState("all"),[program,setProgram]=useState(""),[belt,setBelt]=useState("");
 const [sort,setSort]=useState<"name"|"enrollment"|"status">("name"),[sortOrder,setSortOrder]=useState<"asc"|"desc">("asc"),[page,setPage]=useState(1);
 const [showAdd,setShowAdd]=useState(false),[form,setForm]=useState(blankStudent),[formError,setFormError]=useState("");
 const [notes,setNotes]=useState<RosterStudent|null>(null),[toDelete,setToDelete]=useState<RosterStudent|null>(null);
 useEffect(()=>{const f=searchParams.get("filter");setStatus(f==="needs-attention"?"At Risk":f==="needs-followup"?"On Hold":f==="overdue"?"Inactive":"all");setPage(1);},[searchParams]);
 const roster=trpc.students.getListWithFilters.useQuery({page,limit:PAGE_SIZE,search:search.trim()||undefined,status:status==="all"?undefined:status,program:program||undefined,beltRank:belt||undefined,sortBy:sort,sortOrder});
 const analytics=trpc.students.getAnalytics.useQuery(undefined);
 const programs=trpc.kai.programs.list.useQuery({});
 const programNames=useMemo(()=>[...new Set((programs.data||[]).map(p=>p.name).filter(Boolean))].sort(),[programs.data]);
 const students=roster.data?.students||[];
 const total=Number(roster.data?.total||0);
 useEffect(()=>{if(roster.isSuccess&&page>Math.max(1,Math.ceil(total/PAGE_SIZE)))setPage(Math.max(1,Math.ceil(total/PAGE_SIZE)));},[roster.isSuccess,page,total]);
 const refresh=()=>{void roster.refetch();void analytics.refetch();};
 const create=trpc.students.create.useMutation({onSuccess:()=>{setShowAdd(false);setForm(blankStudent);setFormError("");tutorial?.completeStudentTutorial();setPage(1);refresh();toast.success("Student added");},onError:error=>setFormError(error.message||"Unable to add student.")});
 const remove=trpc.students.delete.useMutation({onSuccess:()=>{setToDelete(null);refresh();toast.success("Student deleted");},onError:error=>toast.error(error.message||"Unable to delete student.")});
 const update=(key:keyof typeof form,value:string)=>{setForm(prev=>({...prev,[key]:value}));setFormError("");};
 const openAdd=()=>{setForm(blankStudent);setFormError("");setShowAdd(true);};
 const submit=(e:React.FormEvent)=>{e.preventDefault();if(create.isPending)return;const firstName=form.firstName.trim(),lastName=form.lastName.trim();
   if(!firstName||!lastName){setFormError("Enter the student's first and last name.");return;}
   if(form.dateOfBirth&&birthAge(form.dateOfBirth)===null){setFormError("Enter a valid date of birth.");return;}
   create.mutate({firstName,lastName,email:form.email.trim()||null,phone:form.phone.trim()||null,dateOfBirth:form.dateOfBirth||null,beltRank:form.beltRank.trim()||null,program:form.program||null,status:form.status});
 };
 const clear=()=>{setSearch("");setStatus("all");setProgram("");setBelt("");setPage(1);};
 const resetPage=(fn:(value:string)=>void)=>(value:string)=>{fn(value);setPage(1);};
 const today=new Date(),maxDOB=`${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,"0")}-${String(today.getDate()).padStart(2,"0")}`;
 return <>
   <StudentRosterWorkspace theme={theme} students={students} analytics={analytics.data} loading={roster.isLoading} error={roster.isError}
    analyticsLoading={analytics.isLoading} analyticsError={analytics.isError} total={total} page={page} pageSize={PAGE_SIZE} search={search} status={status} program={program} belt={belt}
    sort={sort} sortOrder={sortOrder} onSearch={resetPage(setSearch)} onStatus={resetPage(setStatus)} onProgram={resetPage(setProgram)} onBelt={resetPage(setBelt)}
    onSort={value=>{setSort(value);setPage(1);}} onSortOrder={()=>{setSortOrder(v=>v==="asc"?"desc":"asc");setPage(1);}} onPage={setPage} onClear={clear} onAdd={openAdd}
    onRetry={()=>void roster.refetch()} onRetryAnalytics={()=>void analytics.refetch()} onProfile={s=>navigate(`/students/${s.id}`)} onNotes={id=>setNotes(students.find(s=>s.id===id)||null)}
    onDelete={setToDelete} programs={programNames}/>
   {notes&&<StudentNotesDrawer studentId={notes.id} studentName={fullName(notes)} isOpen={!!notes} onClose={()=>setNotes(null)}/>}
   <Dialog open={showAdd} onOpenChange={v=>{setShowAdd(v);if(!v)setFormError("");}}>
    <DialogContent data-student-theme={theme} className="df-student-dialog sm:max-w-[540px] max-h-[90dvh] overflow-y-auto">
     <DialogHeader><DialogTitle>Add student</DialogTitle><DialogDescription>Start a student record. You can complete the rest of their profile later.</DialogDescription></DialogHeader>
     <form className="df-student-form" onSubmit={submit}>
      <div className="df-student-form-row" data-tutorial-id="student-name-field">
       <div><label htmlFor="new-first">First name *</label><input id="new-first" required value={form.firstName} onChange={e=>update("firstName",e.target.value)} autoComplete="given-name"/></div>
       <div><label htmlFor="new-last">Last name *</label><input id="new-last" required value={form.lastName} onChange={e=>update("lastName",e.target.value)} autoComplete="family-name"/></div>
      </div>
      <div className="df-student-form-row" data-tutorial-id="student-contact-field">
       <div><label htmlFor="new-email">Email</label><input id="new-email" type="email" value={form.email} onChange={e=>update("email",e.target.value)} placeholder="Optional"/></div>
       <div><label htmlFor="new-phone">Phone</label><input id="new-phone" type="tel" value={form.phone} onChange={e=>update("phone",e.target.value)} placeholder="Optional"/></div>
      </div>
      <div className="df-student-form-row">
       <div><label htmlFor="new-dob">Date of birth</label><input id="new-dob" type="date" max={maxDOB} value={form.dateOfBirth} onChange={e=>update("dateOfBirth",e.target.value)}/></div>
       <div><label htmlFor="new-belt">Belt rank</label><input id="new-belt" value={form.beltRank} onChange={e=>update("beltRank",e.target.value)} placeholder="e.g. White Belt"/></div>
      </div>
      <div className="df-student-form-row">
       <div><label htmlFor="new-program">Program</label><select id="new-program" value={form.program} onChange={e=>update("program",e.target.value)}><option value="">Not assigned</option>{programNames.map(name=><option key={name}>{name}</option>)}</select></div>
       <div><label htmlFor="new-status">Membership status</label><select id="new-status" value={form.status} onChange={e=>update("status",e.target.value)}><option>Active</option><option>On Hold</option><option>Inactive</option></select></div>
      </div>
      {formError&&<p className="df-student-form-error" role="alert">{formError}</p>}
      <DialogFooter><button className="df-student-secondary" type="button" onClick={()=>setShowAdd(false)}>Cancel</button><button data-tutorial-id="student-save-btn" className="df-student-primary" type="submit" disabled={create.isPending}>{create.isPending?"Saving…":"Add student"}</button></DialogFooter>
     </form>
    </DialogContent>
   </Dialog>
   <AlertDialog open={!!toDelete} onOpenChange={open=>{if(!open)setToDelete(null);}}>
     <AlertDialogContent data-student-theme={theme} className="df-student-dialog"><AlertDialogHeader><AlertDialogTitle>Delete {toDelete?fullName(toDelete):"student"}?</AlertDialogTitle><AlertDialogDescription>This permanently removes the student record. This cannot be undone.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel className="df-student-secondary">Cancel</AlertDialogCancel><AlertDialogAction className="df-student-primary" disabled={remove.isPending} onClick={e=>{e.preventDefault();if(toDelete)remove.mutate({id:toDelete.id});}}>{remove.isPending?"Deleting…":"Delete student"}</AlertDialogAction></AlertDialogFooter></AlertDialogContent>
   </AlertDialog>
 </>;
}
export default function StudentsElevated(){return <ManagementLayout><StudentsElevatedContent/></ManagementLayout>;}
