import { defineConfig } from 'vitest/config'
import { fileURLToPath } from 'node:url'
const at=(path:string)=>fileURLToPath(new URL(path,import.meta.url))
export default defineConfig({
  resolve:{dedupe:['react','react-dom'],alias:{'@shared':at('./shared'),'@':at('./client/src')}},
  test:{environment:'node',pool:'forks',minWorkers:1,maxWorkers:2,include:[
    'server/booking.test.mjs',
    'server/{creativeGeneration,reviewRules,schoolBrief,schoolOperations,memberPortalAccess,studentIdentity,academyWorkflows,commercePolicy,masterDashboardRouter,growthRules,workspaceRouter}.test.ts',
    'server/_core/organization.test.ts','server/auth/localAuthRouter.test.ts',
    'client/src/components/{classScheduleModel,studentRosterModel,leadOrbitModel,floorWorkspaceModel}.test.ts','client/src/components/Commerce.test.tsx',
    'client/src/routes/access.test.ts',
  ]}
})
