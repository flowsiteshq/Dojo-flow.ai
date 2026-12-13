import {it,expect} from 'vitest'
import {schoolBrief} from './schoolBrief'
const sample={active_students:4,total_students:7,todays_attendance:2,total_leads:9,new_leads:1,monthly_revenue:84.35,alerts:[],trials_scheduled:3,todays_classes:[{name:'Taekwondo',time:'15:30',enrolled:4}]}
it('uses school records rather than sample classes or made up revenue',()=>{
 expect(schoolBrief('class schedule',sample)).toContain('Taekwondo')
 expect(schoolBrief('tuition',sample)).toContain('$84.35')
 expect(schoolBrief('how many students?',sample)).toContain('4 active')
})
it('does not report a write or send based on a text prompt',()=>{
 expect(schoolBrief('send an email to leads',sample)).toMatch(/^No action taken/)
 expect(schoolBrief('update a payment',sample)).toMatch(/^No action taken/)
})
