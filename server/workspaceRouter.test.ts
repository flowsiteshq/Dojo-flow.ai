import {it,expect,vi} from 'vitest'
import {workspaceRouter} from './workspaceRouter'
import {creditRouter} from './creditRouter'
import {schoolDate,scheduledOccurrences} from './kaiOverview'
const make=(role:string)=>({user:{id:8,globalRole:'user'},currentOrganizationId:3,organizationRole:role,db:{select:vi.fn(),transaction:vi.fn()}} as any)
it('prevents unauthenticated or unbound lookup and prevents read-only waitlist edits',async()=>{
 const ctx=make('read_only')
 await expect(workspaceRouter.createCaller({...ctx,user:null}).find({q:'Ali'})).rejects.toMatchObject({code:'UNAUTHORIZED'})
 await expect(workspaceRouter.createCaller({...ctx,currentOrganizationId:null}).today()).rejects.toMatchObject({code:'FORBIDDEN'})
 await expect(workspaceRouter.createCaller(ctx).joinWaitlist({classId:1,studentId:2})).rejects.toMatchObject({code:'FORBIDDEN'})
 expect(ctx.db.transaction).not.toHaveBeenCalled()
})
it('rejects a queue entry for an enrolled student',async()=>{
 const ctx=make('owner'),chain:any={}
 for(const method of ['select','where','from'])chain[method]=()=>chain
 chain.for=()=>[{id:9}];chain.then=(resolve:any)=>resolve([{id:1}])
 chain.insert=vi.fn();ctx.db.transaction.mockImplementation((cb:any)=>cb(chain))
 await expect(workspaceRouter.createCaller(ctx).joinWaitlist({studentId:2,classId:1})).rejects.toMatchObject({code:'CONFLICT'})
 expect(chain.insert).not.toHaveBeenCalled()
})
it('does not allow staff to change instructor requirements or self-issue credits',async()=>{
 const ctx=make('staff')
 const plan={studentId:2,currentBelt:'Green',nextBelt:'Blue',review:null,classesRequired:24,attendanceRequired:80}
 await expect(workspaceRouter.createCaller(ctx).setRankPlan(plan)).rejects.toMatchObject({code:'FORBIDDEN'})
 await expect(creditRouter.createCaller(make('owner')).adminAddCredits({amount:100})).rejects.toMatchObject({code:'FORBIDDEN'})
 expect(ctx.db.transaction).not.toHaveBeenCalled()
})
it('uses the school calendar, taking cancellations and one-time events into account',()=>{
 const day=schoolDate(new Date('2026-12-14T02:00:00Z'),'America/Chicago')
 expect(day).toBe('2026-12-13')
 const row={id:7,name:'Sunday group',dayOfWeek:'Sunday',startDate:'2026-12-01',endDate:null,recurringPattern:'weekly',enrolled:10,capacity:14}
 const special={...row,id:8,recurringPattern:'one_time',startDate:day}
 const result=scheduledOccurrences([row,special],[{classId:7,sessionDate:day,status:'cancelled'}],day)
 expect(result.todayClasses).toEqual([special])
})
