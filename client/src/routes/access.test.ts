import {expect,it} from 'vitest'
import { independentSession } from './access'
it('keeps public, member, staff kiosk and platform sign-ins independent',()=>{
 for(const path of ['/student-login','/student-portal','/student-settings','/kiosk/demo/checkin','/pricing','/admin/organizations','/master','/owner/onboarding','/staff/login','/lead-capture'])expect(independentSession(path)).toBe(true)
})
it('keeps the similarly named school workspaces protected',()=>{
 for(const path of ['/students','/students/4','/staff','/kiosk-studio','/events','/billing','/promotions','/settings','/kai'])expect(independentSession(path)).toBe(false)
})
