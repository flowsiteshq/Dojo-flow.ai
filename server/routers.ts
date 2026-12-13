import { leadsRouter, leadSourcesRouter } from "./leadsRouter";
import { schoolReport } from "./schoolReport";
import { schoolManager, schoolReader } from "./schoolManagement";
import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { setupWizardRouter } from "./setupWizardRouter";
import { billingRouter } from "./billingRouter";
import { webhookRouter } from "./webhookRouter";
import { campaignsRouter } from "./campaignsRouter";
import { automationRouter } from "./automationRouter";
import { conversationsRouter } from "./conversationsRouter";
import { authRouter } from "./authRouter";
import { smsReminderRouter } from "./smsReminderRouter";
import { kioskDirectRouter } from "./kioskDirectRouter";
import { kioskRouter } from "./kioskRouter";
import { membershipPlansRouter } from "./membershipPlansRouter";
import { classEntitlementsRouter } from "./classEntitlementsRouter";
import { oneTimeFeesRouter } from "./oneTimeFeesRouter";
import { discountsRouter } from "./discountsRouter";
import { addOnsRouter } from "./addOnsRouter";
import { merchandiseRouter } from "./merchandiseRouter";
import { kaiDataRouter } from "./kaiDataRouter";
import { navBadgesRouter } from "./navBadgesRouter";
import { floorPlansRouter } from "./floorPlansRouter";
import { ownerAuthRouter } from "./ownerAuthRouter";
import { onboardingRouter } from "./onboardingRouter";
import { staffAuthRouter } from "./staffAuthRouter";
import { studentAuthRouter } from "./studentAuthRouter";
import { googleAuthRouter } from "./googleAuthRouter";
import { kaiOnboardingRouter } from "./kaiOnboardingRouter";
import { kaiProfileOnboardingRouter } from "./kaiProfileOnboardingRouter";
import { kaiOnboardingStateMachineRouter } from "./kaiOnboardingStateMachine";
import { setupModeRouter } from "./setupModeRouter";
import { subscriptionRouter } from "./subscriptionRouter";
import { welcomeMessageRouter } from "./welcomeMessageRouter";
import { creditRouter } from "./creditRouter";
import { userRouter } from "./userRouter";
import { platformRouter } from "./platformRouter";
import { platformAdminAuthRouter } from "./platformAdminAuth";
import { masterDashboardRouter } from "./masterDashboardRouter";
import { ownerProfileRouter } from "./ownerProfileRouter";
import { kaiCommandRouter } from "./kaiCommandRouter";
import { kaiStudentsRouter } from "./kaiStudentsRouter";
import { kioskDesignerRouter } from './kioskDesignerRouter';
import { kioskSettingsRouter } from './kioskSettingsRouter';
import { kioskStudioRouter } from './kioskStudioRouter';
import { kioskDeviceRouter } from './kioskDeviceRouter';
import { kioskManagerRouter } from './kioskManagerRouter';
import { paymentProviderRouter } from './paymentProviderRouter';
import { schoolProfileRouter } from './schoolProfileRouter';
import { pcBankCardRouter } from './pcBankCardRouter';
import { messagingRouter } from './routers/messaging';
import { emailTemplatesRouter } from './emailTemplatesRouter';
import { organizationsRouter } from './routers/organizations';
import { classesRouter } from './classesRouter';
import { publicLeadRouter } from './publicLeadRouter';
import { waiverRouter } from './waiverRouter';
import { tutorialRouter } from './tutorialRouter';
import { kaiCreativeRouter } from './kaiCreativeRouter';
import { brandDnaRouter } from './brandDnaRouter';
import { publicProcedure, protectedProcedure, orgScopedProcedure, router } from "./_core/trpc";
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import * as bcrypt from "bcryptjs";
import { getDb } from "./db";
import { staffPins as pinTable } from "../drizzle/schema";
import { organizationUsers } from "../drizzle/schema";
import { eq, and, isNull } from "drizzle-orm";

// Helper functions for CRM queries
async function executeCRMFunction(name: string, args: any, ctx?: any) {
  const { getDashboardStats, searchStudents, getStudentCardForKai } = await import("./db");
  
  if (!ctx?.currentOrganizationId) throw new Error('Select a school first.');
  switch (name) {
    case 'get_dashboard_stats':

      
      // Call the dashboard.getStats endpoint directly
      const { getDb: getDbForStats } = await import("./db");
      const { students: studentsForStats, leads: leadsForStats, studentAttendance: attendanceForStats } = await import("../drizzle/schema");
      const { eq: eqForStats, and: andForStats, count: countForStats, gte: gteForStats } = await import("drizzle-orm");
      
      const dbForStats = await getDbForStats();
      if (!dbForStats) return { error: 'Database not available' };
      
      const orgId = ctx?.currentOrganizationId;
      if (!orgId) {
        return {
          activeStudents: 0,
          totalStudents: 0,
          activeLeads: 0,
          totalLeads: 0,
          attendanceToday: 0,
          atRiskStudents: 0,
        };
      }
      
      // Build base conditions
      const studentBaseCondition = args.locationId
        ? andForStats(eqForStats(studentsForStats.organizationId, orgId))
        : eqForStats(studentsForStats.organizationId, orgId);
      
      const leadBaseCondition = args.locationId
        ? andForStats(eqForStats(leadsForStats.organizationId, orgId), eqForStats(leadsForStats.locationId, args.locationId))
        : eqForStats(leadsForStats.organizationId, orgId);
      
      // Count active students
      const activeStudentsResult = await dbForStats.select({ count: countForStats() })
        .from(studentsForStats)
        .where(andForStats(
          studentBaseCondition,
          eqForStats(studentsForStats.status, 'Active')
        ));
      
      // Count total students
      const totalStudentsResult = await dbForStats.select({ count: countForStats() })
        .from(studentsForStats)
        .where(studentBaseCondition);
      
      // Count active leads
      const activeLeadsResult = await dbForStats.select({ count: countForStats() })
        .from(leadsForStats)
        .where(leadBaseCondition);
      
      // Count total leads
      const totalLeadsResult = await dbForStats.select({ count: countForStats() })
        .from(leadsForStats)
        .where(leadBaseCondition);
      
      // Today's attendance
      const now = new Date();
      const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const todayAttendanceResult = await dbForStats.select({ count: countForStats() })
        .from(attendanceForStats).innerJoin(studentsForStats,eqForStats(studentsForStats.id,attendanceForStats.studentId))
        .where(andForStats(studentBaseCondition,
          gteForStats(attendanceForStats.checkedInAt, todayStart.toISOString()),
          eqForStats(attendanceForStats.status, 'attended')
        ));
      
      // At-risk students (inactive status)
      const atRiskStudentsResult = await dbForStats.select({ count: countForStats() })
        .from(studentsForStats)
        .where(andForStats(
          studentBaseCondition,
          eqForStats(studentsForStats.status, 'Inactive')
        ));
      
      const result = {
        activeStudents: activeStudentsResult[0]?.count || 0,
        totalStudents: totalStudentsResult[0]?.count || 0,
        activeLeads: activeLeadsResult[0]?.count || 0,
        totalLeads: totalLeadsResult[0]?.count || 0,
        attendanceToday: todayAttendanceResult[0]?.count || 0,
        atRiskStudents: atRiskStudentsResult[0]?.count || 0,
      };
      
      return result;
    
    case 'get_student_count':
      const stats = await getDashboardStats(ctx.currentOrganizationId);
      return { count: stats?.total_students || 0, status: args.status || 'all' };
    
    case 'find_student':
      
      if (!ctx?.currentOrganizationId) {
        return { error: 'Organization context missing' };
      }
      
      const students = await searchStudents(args.query, ctx.currentOrganizationId);
      
      if (students && students.length > 0) {
        const student = students[0];
        
        if (!student || !student.id) {
          return { error: 'Invalid student data' };
        }
        
        
        // Get rich card data
        try {
          const cardData = await getStudentCardForKai(student.id, ctx.currentOrganizationId, null);
          
          if (cardData) {
            return {
              type: 'student_card',
              student: cardData
            };
          } else {
            return { error: 'Could not load student card data' };
          }
        } catch (err) {
          return { error: 'Error loading student data' };
        }
      }
      
      return { error: 'Student not found' };
    
    case 'get_revenue':
      const revenueStats = await getDashboardStats(ctx.currentOrganizationId);
      return { revenue: revenueStats?.monthly_revenue || 0, period: args.period || 'month' };
    
    case 'get_leads':
      const leadStats = await getDashboardStats(ctx.currentOrganizationId);
      return { count: leadStats?.total_leads || 0, status: args.status || 'all' };
    
    case 'search_students':
      const searchedStudents = await searchStudents(args.query, ctx.currentOrganizationId);
      
      // If single student found, return full card data
      if (searchedStudents.length === 1) {
        const student = searchedStudents[0];
        try {
          const cardData = await getStudentCardForKai(student.id, ctx.currentOrganizationId, null);
          if (cardData) {
            return {
              type: 'student_card',
              student: cardData
            };
          }
        } catch (err) {
        }
      }
      
      // Multiple students or error - return list format
      return {
        students: searchedStudents.map(s => ({
          id: s.id,
          name: `${s.firstName} ${s.lastName}`,
          beltRank: s.beltRank,
          program: s.program,
          status: s.status
        }))
      };
    
    case 'get_student':
      const { getDb: getDbForStudent } = await import("./db");
      const { students: studentsTable } = await import("../drizzle/schema");
      const { eq: eqStudent } = await import("drizzle-orm");
      
      const dbStudent = await getDbForStudent();
      if (!dbStudent) return { error: 'Database not available' };
      
      const studentResult = await dbStudent.select().from(studentsTable)
        .where(and(eqStudent(studentsTable.id, args.studentId),eq(studentsTable.organizationId,ctx.currentOrganizationId)))
        .limit(1);
      
      if (studentResult.length > 0) {
        const s = studentResult[0];
        return {
          id: s.id,
          name: `${s.firstName} ${s.lastName}`,
          email: s.email,
          phone: s.phone,
          beltRank: s.beltRank,
          program: s.program,
          status: s.status,
          membershipStatus: s.membershipStatus,
          guardianName: s.guardianName,
          guardianPhone: s.guardianPhone
        };
      }
      return { error: 'Student not found' };
    
    case 'list_at_risk_students':
      const { getDb: getDbForAtRisk } = await import("./db");
      const { students: studentsAtRisk } = await import("../drizzle/schema");
      const { or: orAtRisk, eq: eqAtRisk } = await import("drizzle-orm");
      
      const dbAtRisk = await getDbForAtRisk();
      if (!dbAtRisk) return { error: 'Database not available' };
      
      const atRiskStudents = await dbAtRisk.select().from(studentsAtRisk)
        .where(and(eq(studentsAtRisk.organizationId,ctx.currentOrganizationId),
          orAtRisk(
            eqAtRisk(studentsAtRisk.status, 'Inactive'),
            eqAtRisk(studentsAtRisk.status, 'On Hold')
          )
        ))
        .limit(50);
      
      return {
        students: atRiskStudents.map(s => ({
          id: s.id,
          name: `${s.firstName} ${s.lastName}`,
          status: s.status,
          beltRank: s.beltRank,
          program: s.program
        }))
      };
    
    case 'list_late_payments': {
      const overview=await (await import('./kaiOverview')).getKaiOverview(ctx.currentOrganizationId);
      return overview?.pastDue==null?{error:'Billing data unavailable'}:{count:overview.pastDue,period:'overdue invoices'};
    }
    case 'search_leads':
      const { getDb: getDbForLeads } = await import("./db");
      const { leads: leadsTable } = await import("../drizzle/schema");
      const { like: likeLeads, or: orLeads } = await import("drizzle-orm");
      
      const dbLeads = await getDbForLeads();
      if (!dbLeads) return { error: 'Database not available' };
      
      const searchedLeads = await dbLeads.select().from(leadsTable)
        .where(and(eq(leadsTable.organizationId,ctx.currentOrganizationId),
          orLeads(
            likeLeads(leadsTable.firstName, `%${args.query}%`),
            likeLeads(leadsTable.lastName, `%${args.query}%`),
            likeLeads(leadsTable.email, `%${args.query}%`),
            likeLeads(leadsTable.phone, `%${args.query}%`)
          )
        ))
        .limit(20);
      
      return {
        leads: searchedLeads.map(l => ({
          id: l.id,
          name: `${l.firstName} ${l.lastName}`,
          email: l.email,
          phone: l.phone,
          status: l.status,
          source: l.source
        }))
      };
    
    case 'get_lead':
      const { getDb: getDbForLead } = await import("./db");
      const { leads: leadsTableSingle } = await import("../drizzle/schema");
      const { eq: eqLead } = await import("drizzle-orm");
      
      const dbLead = await getDbForLead();
      if (!dbLead) return { error: 'Database not available' };
      
      const leadResult = await dbLead.select().from(leadsTableSingle)
        .where(and(eqLead(leadsTableSingle.id, args.leadId),eq(leadsTableSingle.organizationId,ctx.currentOrganizationId)))
        .limit(1);
      
      if (leadResult.length > 0) {
        const l = leadResult[0];
        return {
          id: l.id,
          name: `${l.firstName} ${l.lastName}`,
          email: l.email,
          phone: l.phone,
          status: l.status,
          source: l.source,
          message: l.message,
          notes: l.notes
        };
      }
      return { error: 'Lead not found' };
    
    case 'find_lead':
      const { getDb } = await import("./db");
      const { leads } = await import("../drizzle/schema");
      const { like, or } = await import("drizzle-orm");
      
      const db = await getDb();
      if (!db) return { error: 'Database not available' };
      
      // Search leads by name
      const searchResults = await db.select().from(leads)
        .where(and(eq(leads.organizationId,ctx.currentOrganizationId),
          or(
            like(leads.firstName, `%${args.query}%`),
            like(leads.lastName, `%${args.query}%`)
          )
        ))
        .limit(1);
      
      if (searchResults.length > 0) {
        const lead = searchResults[0];
        return {
          type: 'lead_lookup',
          lead: {
            first_name: lead.firstName,
            last_name: lead.lastName,
            email: lead.email,
            phone: lead.phone,
            status: lead.status,
            source: lead.source,
            notes: lead.notes,
          }
        };
      }
      return { error: 'Lead not found' };
    
    case 'get_checkins':
    case 'get_classes': {
      const metrics=await getDashboardStats(ctx.currentOrganizationId);
      if(!metrics)return {error:'Schedule unavailable'};
      return name==='get_checkins'?{count:metrics.todays_attendance,period:'today'}:{classes:metrics.todays_classes,date:'today'};
    }
    case 'get_inactive_students': {
      const overview=await (await import('./kaiOverview')).getKaiOverview(ctx.currentOrganizationId);
      return overview?.atRisk==null?{error:'Attendance unavailable'}:{count:overview.atRisk,period:'14 days without attendance'};
    }
    default:
      return { error: 'Unknown function' };
  }
}

function formatFunctionResults(results: any[]): { text: string; ui_blocks: any[] } {
  if (results.length === 0) return { text: 'No results found.', ui_blocks: [] };
  
  const result = results[0];
  
  if (result.error) {
    return { text: `I couldn't find that information: ${result.error}`, ui_blocks: [] };
  }
  
  if (Array.isArray(result.classes)) return {text:result.classes.length?result.classes.map((c:any)=>[c.time,c.name].join(' · ')).join('\n'):'No classes scheduled today.',ui_blocks:[]};
  // Handle search_students results
  if (result.students && Array.isArray(result.students)) {
    if (result.students.length === 0) {
      return { text: "I couldn't find any students matching that search.", ui_blocks: [] };
    }
    if (result.students.length === 1) {
      const s = result.students[0];
      return {
        text: `I found ${s.name}. They're a ${s.beltRank} in the ${s.program} program.`,
        ui_blocks: [{
          type: 'student_card',
          studentId: s.id,
          label: s.name
        }]
      };
    }
    const ids = result.students.map((s: any) => s.id);
    const count = result.students.length;
    return {
      text: `I found ${count} students. Click to view their details.`,
      ui_blocks: [{
        type: 'student_list',
        studentIds: ids,
        label: `${count} students`
      }]
    };
  }
  
  // Handle get_student result
  if (result.id && result.name && result.beltRank) {
    return {
      text: `Here's ${result.name}. They're a ${result.beltRank} in the ${result.program} program.`,
      ui_blocks: [{
        type: 'student_card',
        studentId: result.id,
        label: result.name
      }]
    };
  }
  
  // Handle search_leads results
  if (result.leads && Array.isArray(result.leads)) {
    if (result.leads.length === 0) {
      return { text: "I couldn't find any leads matching that search.", ui_blocks: [] };
    }
    if (result.leads.length === 1) {
      const l = result.leads[0];
      return {
        text: `I found ${l.name}. Status: ${l.status}.`,
        ui_blocks: [{
          type: 'lead_card',
          leadId: l.id,
          label: l.name
        }]
      };
    }
    const ids = result.leads.map((l: any) => l.id);
    const count = result.leads.length;
    return {
      text: `I found ${count} leads. Click to view their details.`,
      ui_blocks: [{
        type: 'lead_list',
        leadIds: ids,
        label: `${count} leads`
      }]
    };
  }
  
  // Handle student_card result (new rich card format)
  if (result.type === 'student_card' && result.student) {
    const s = result.student;
    return {
      text: `Here's ${s.fullName}'s profile:`,
      ui_blocks: [{
        type: 'student_card',
        student: s,
        label: s.fullName
      }]
    };
  }
  
  // Handle student_lookup result (legacy format)
  if (result.type === 'student_lookup') {
    const s = result.student;
    return {
      text: `Found ${s.first_name} ${s.last_name}: ${s.belt_rank} belt, ${s.status}, ${s.membership_status} membership.`,
      ui_blocks: []
    };
  }
  
  // Handle get_dashboard_stats results
  if (result.activeStudents !== undefined || result.totalStudents !== undefined) {
    const active = result.activeStudents || 0;
    const total = result.totalStudents || 0;
    const leads = result.activeLeads || 0;
    const attendance = result.attendanceToday || 0;
    const atRisk = result.atRiskStudents || 0;
    
    let text = `You currently have ${active} active students across your organization.`;
    
    if (total > active) {
      text += ` (${total} total including inactive)`;
    }
    
    if (leads > 0) {
      text += ` You also have ${leads} active leads in your pipeline.`;
    }
    
    if (attendance > 0) {
      text += ` ${attendance} students attended today.`;
    }
    
    if (atRisk > 0) {
      text += ` Note: ${atRisk} students are currently inactive.`;
    }
    
    return { text, ui_blocks: [] };
  }
  
    if (result.count !== undefined) {
    return { text: `Found ${result.count} results.`, ui_blocks: [] };
  }
  
  if (result.revenue !== undefined) {
    return { text: `Revenue: $${result.revenue}`, ui_blocks: [] };
  }
  
  return { text: JSON.stringify(result), ui_blocks: [] };
}

import { workspaceRouter } from "./workspaceRouter";
function retiredDeletion(): never {
  throw new TRPCError({
    code: "NOT_IMPLEMENTED",
    message: "Student deletion requests are retired. A school administrator can archive a student from the roster.",
  });
}

export const appRouter = router({
  workspace: workspaceRouter,
    // if you need to use socket.io, read and register route in server/_core/index.ts, all api should start with '/api/' so that the gateway can route correctly
  system: systemRouter,
  organizations: organizationsRouter,
  kaiCommand: kaiCommandRouter,
  kaiStudents: kaiStudentsRouter,
  kioskDesigner: kioskDesignerRouter,
  kioskSettings: kioskSettingsRouter,
  kioskStudio: kioskStudioRouter,
  kioskManager: kioskManagerRouter,
  kioskDevice: kioskDeviceRouter,
  
  // Platform Admin CRM (internal only)
  platform: platformRouter,
  platformAuth: platformAdminAuthRouter,
  masterDashboard: masterDashboardRouter,
  
  // Multi-tenant authentication (public)
  classes: classesRouter,
  ownerAuth: ownerAuthRouter,
  staffAuth: staffAuthRouter,
  studentAuth: studentAuthRouter,
  googleAuth: googleAuthRouter,
  welcomeMessage: welcomeMessageRouter,
  emailTemplates: emailTemplatesRouter,
  onboarding: onboardingRouter,
  kaiOnboarding: kaiOnboardingRouter,
  kaiProfileOnboarding: kaiProfileOnboardingRouter,
  kaiOnboardingSM: kaiOnboardingStateMachineRouter,
  tutorial: tutorialRouter,
  kaiCreative: kaiCreativeRouter,
  brandDna: brandDnaRouter,
  setupMode: setupModeRouter,
  subscription: subscriptionRouter,
  credits: creditRouter,
  ownerProfile: ownerProfileRouter,
  user: userRouter,
  paymentProvider: paymentProviderRouter,
  schoolProfile: schoolProfileRouter,
  pcBankCard: pcBankCardRouter,
  dojoFlowMessaging: messagingRouter,
  publicLead: publicLeadRouter,
  waiver: waiverRouter,
  
  // File upload for attachments
  upload: router({
    // Upload a file attachment (image or document)
    uploadAttachment: protectedProcedure
      .input(z.object({
        fileName: z.string(),
        fileData: z.string(), // base64 data URL
        fileType: z.string(), // MIME type
        fileSize: z.number(), // Size in bytes
        context: z.enum(['kai-command', 'message', 'general']).default('general'),
      }))
      .mutation(async ({ input, ctx }) => {
        const { storagePut } = await import("./storage");
        
        // Validate file size (max 10MB)
        const maxSize = 10 * 1024 * 1024; // 10MB
        if (input.fileSize > maxSize) {
          throw new Error('File size exceeds 10MB limit');
        }
        
        // Validate file type
        const allowedTypes = [
          // Images
          'image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/webp',
          // Documents
          'application/pdf', 
          'application/msword', 
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          'text/plain',
          // Spreadsheets
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', // xlsx
          'application/vnd.ms-excel', // xls
          'text/csv', // csv
          'application/octet-stream', // fallback for xlsx when browser doesn't detect type
        ];
        
        // Also check by file extension for xlsx files that may have wrong MIME type
        const isSpreadsheetByExtension = 
          input.fileName.toLowerCase().endsWith('.xlsx') ||
          input.fileName.toLowerCase().endsWith('.xls') ||
          input.fileName.toLowerCase().endsWith('.csv');
        
        if (!allowedTypes.includes(input.fileType) && !isSpreadsheetByExtension) {
          throw new Error(`File type not supported: ${input.fileType}. Allowed: images (jpg, png, gif, webp), documents (pdf, doc, docx, txt), and spreadsheets (xlsx, xls, csv)`);
        }
        
        // Extract base64 data from data URL
        const base64Match = input.fileData.match(/^data:[^;]+;base64,(.+)$/);
        if (!base64Match) {
          throw new Error('Invalid file data format');
        }
        
        const buffer = Buffer.from(base64Match[1], 'base64');
        
        // Generate unique key with timestamp and random suffix
        const timestamp = Date.now();
        const randomSuffix = Math.random().toString(36).substring(2, 8);
        const sanitizedFileName = input.fileName.replace(/[^a-zA-Z0-9.-]/g, '_');
        const userId = ctx.user?.id || 'anonymous';
        const key = `attachments/${input.context}/${userId}/${timestamp}-${randomSuffix}-${sanitizedFileName}`;
        
        // Upload to S3
        const result = await storagePut(key, buffer, input.fileType);
        
        return {
          success: true,
          url: result.url,
          key: result.key,
          fileName: input.fileName,
          fileType: input.fileType,
          fileSize: input.fileSize,
        };
      }),
    
    // Get allowed file types
    getAllowedTypes: publicProcedure
      .query(() => {
        return {
          images: ['image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/webp'],
          documents: ['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'text/plain'],
          spreadsheets: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.ms-excel', 'text/csv'],
          maxSize: 10 * 1024 * 1024, // 10MB
          maxSizeLabel: '10MB',
        };
      }),
  }),
  setupWizard: setupWizardRouter,
  kioskDirect: kioskDirectRouter,
  kiosk: kioskRouter,
  billing: billingRouter,
  membershipPlans: membershipPlansRouter,
  classEntitlements: classEntitlementsRouter,
  oneTimeFees: oneTimeFeesRouter,
  discounts: discountsRouter,
  addOns: addOnsRouter,
  merchandise: merchandiseRouter,
  kaiData: kaiDataRouter,
  navBadges: navBadgesRouter,
  floorPlans: floorPlansRouter,
  webhook: webhookRouter,
  campaigns: campaignsRouter,
  automation: automationRouter,
  conversations: conversationsRouter,
  smsReminders: smsReminderRouter,
  auth: router({
    // User profile endpoint
    getCurrentUser: authRouter.getCurrentUser,
    
    // Organization selection for multi-org users
    selectOrganization: authRouter.selectOrganization,
    
    // Update user profile
    updateProfile: authRouter.updateProfile,
    
    // Profile picture management
    uploadProfilePicture: authRouter.uploadProfilePicture,
    deleteProfilePicture: authRouter.deleteProfilePicture,
    
    // The public login screen has no verified school. Never fall back to the first tenant.
    getKioskSettings: publicProcedure.query(() => ({businessName: "DojoFlow", logoSquare: null})),

    // Legacy endpoints
    me: publicProcedure.query(({ ctx }) => {
      if (!ctx.user) return null;
      const {id, openId, name, email, role, globalRole, photoUrl, photoUrlSmall, phone, bio, displayName, preferredName, createdAt, lastSignedIn, loginMethod} = ctx.user;
      return {id, openId, name, email, role, globalRole, photoUrl, photoUrlSmall, phone, bio, displayName, preferredName, createdAt, lastSignedIn, loginMethod, activeOrgId:ctx.currentOrganizationId, organizationRole:ctx.organizationRole};
    }),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, cookieOptions);
      ctx.res.clearCookie("session", cookieOptions);
      ctx.req.session?.destroy?.(() => {});
      return {
        success: true,
      } as const;
    }),
  }),

  // Staff PIN validation for kiosk access
  staff: router({
    validatePin: schoolReader
      .input(z.object({
        pin: z.string().length(4).regex(/^\d{4}$/, "PIN must be 4 digits"),
      }))
      .mutation(async ({ input, ctx }) => {
        const { pin } = input;
        
        const {db,org}=ctx.access;
        const staffPins = await db.select().from(pinTable).where(and(eq(pinTable.organizationId, org),eq(pinTable.isActive,1)));

        // Check PIN against all active staff PINs
        for (const staffPin of staffPins) {
          const isMatch = await bcrypt.compare(pin, staffPin.pinHash);
          if (isMatch) {
            // Update last used timestamp
            await db.update(pinTable).set({lastUsed:new Date().toISOString().slice(0,19).replace('T',' ')}).where(
              and(eq(pinTable.organizationId,org),eq(pinTable.id,staffPin.id)));
            
            return {
              valid: true,
              staffName: staffPin.name,
              role: staffPin.role,
              message: "Access granted"
            };
          }
        }
        
        return {
          valid: false,
          message: "Invalid PIN"
        };
      }),
    
    createPin: schoolManager
      .input(z.object({
        name: z.string().trim().min(1, "Name is required").max(255),
        pin: z.string().length(4).regex(/^\d{4}$/, "PIN must be 4 digits"),
        role: z.string().trim().max(50).optional(),
      }))
      .mutation(async ({ input, ctx }) => {
        const { name, pin, role } = input;
        
        // Hash the PIN before storing
        const pinHash = await bcrypt.hash(pin, 10);
        
        await ctx.access.db.insert(pinTable).values({
          organizationId:ctx.access.org,
          name,
          pinHash,
          role: role || "staff",
          isActive: 1,
        });
        
        return {
          success: true,
          message: `PIN created for ${name}`
        };
      }),
    
    listPins: schoolManager
      .query(async ({ctx}) => {
        const pins = await ctx.access.db.select().from(pinTable).where(eq(pinTable.organizationId, ctx.access.org));
        // Remove pinHash from response for security
        return pins.map(({ pinHash, ...pin }) => pin);
      }),
    
    updatePin: schoolManager
      .input(z.object({
        id: z.number(),
        name: z.string().trim().min(1, "Name is required").max(255),
        pin: z.string().length(4).regex(/^\d{4}$/, "PIN must be 4 digits").optional(),
        role: z.string().trim().max(50).optional(),
      }))
      .mutation(async ({ input, ctx }) => {
        const { id, name, pin, role } = input;
        
        const updates: any = { name, role };
        
        // Only update PIN if provided
        if (pin) {
          updates.pinHash = await bcrypt.hash(pin, 10);
        }
        
        const [changed] = await ctx.access.db.update(pinTable).set(updates).where(and(eq(pinTable.id,id),eq(pinTable.organizationId,ctx.access.org)));
        if (!changed.affectedRows) throw new TRPCError({code:"NOT_FOUND",message:"PIN not found."});
        
        return {
          success: true,
          message: `PIN updated for ${name}`
        };
      }),
    
    toggleActive: schoolManager
      .input(z.object({
        id: z.number(),
        isActive: z.number().int().min(0).max(1),
      }))
      .mutation(async ({ input, ctx }) => {
        const { id, isActive } = input;
        
        const [changed] = await ctx.access.db.update(pinTable).set({isActive}).where(and(eq(pinTable.id,id),eq(pinTable.organizationId,ctx.access.org)));
        if (!changed.affectedRows) throw new TRPCError({code:"NOT_FOUND",message:"PIN not found."});
        
        return {
          success: true,
          message: isActive ? "PIN activated" : "PIN deactivated"
        };
      }),
    
    deletePin: schoolManager
      .input(z.object({
        id: z.number(),
      }))
      .mutation(async ({ input, ctx }) => {
        const { id } = input;
        
        const [changed] = await ctx.access.db.delete(pinTable).where(and(eq(pinTable.id,id),eq(pinTable.organizationId,ctx.access.org)));
        if (!changed.affectedRows) throw new TRPCError({code:"NOT_FOUND",message:"PIN not found."});
        
        return {
          success: true,
          message: "PIN deleted successfully"
        };
      }),
    
    // Get all staff members for mention dropdown
    getAll: schoolReader
      .input(z.object({
        search: z.string().optional(),
        limit: z.number().int().min(1).max(100).optional().default(10),
      }))
      .query(async ({ input, ctx }) => {
        const { getDb } = await import("./db");
        const { teamMembers } = await import("../drizzle/schema");
        const { eq, like, or, sql } = await import("drizzle-orm");
        
        const db = await getDb();
        if (!db) return { staff: [] };
        
        let query = db.select().from(teamMembers).where(and(eq(teamMembers.organizationId,ctx.access.org),eq(teamMembers.isActive, 1)));
        
        if (input.search && input.search.length > 0) {
          const searchPattern = `%${input.search}%`;
          query = db.select().from(teamMembers).where(
            sql`${teamMembers.organizationId} = ${ctx.access.org} AND ${teamMembers.isActive} = 1 AND (${teamMembers.name} LIKE ${searchPattern} OR ${teamMembers.addressAs} LIKE ${searchPattern} OR ${teamMembers.role} LIKE ${searchPattern})`
          );
        }
        
        const staff = await query.limit(input.limit);
        
        return {
          staff: staff.map(s => ({
            id: s.id,
            name: s.addressAs || s.name,
            fullName: s.name,
            role: s.role.charAt(0).toUpperCase() + s.role.slice(1).replace('_', ' '),
            email: s.email,
            photoUrl: s.photoUrl || null,
          }))
        };
      }),
    
    // Update staff member photo
    updatePhoto: schoolManager
      .input(z.object({
        id: z.number(),
        photoUrl: z.string().max(500).refine(v => !v || /^https?:\/\//i.test(v) || /^\/(?!\/)/.test(v)),
      }))
      .mutation(async ({ input, ctx }) => {
        const { getDb } = await import("./db");
        const { teamMembers } = await import("../drizzle/schema");
        const { eq } = await import("drizzle-orm");
        
        const db = await getDb();
        if (!db) throw new Error('Database not available');
        
        await db.update(teamMembers)
          .set({ photoUrl: input.photoUrl })
          .where(and(eq(teamMembers.organizationId,ctx.access.org),eq(teamMembers.id, input.id)));
        
        return { success: true };
      }),
    
    // Get single staff member by ID
    getById: schoolReader
      .input(z.object({ id: z.number() }))
      .query(async ({ input, ctx }) => {
        const { getDb } = await import("./db");
        const { teamMembers } = await import("../drizzle/schema");
        const { eq } = await import("drizzle-orm");
        
        const db = await getDb();
        if (!db) return null;
        
        const [staff] = await db.select().from(teamMembers).where(and(eq(teamMembers.organizationId,ctx.access.org),eq(teamMembers.id, input.id)));
        if (!staff) return null;
        
        return {
          id: staff.id,
          name: staff.name,
          addressAs: staff.addressAs,
          role: staff.role,
          email: staff.email,
          phone: staff.phone,
          photoUrl: staff.photoUrl,
          focusAreas: staff.focusAreas,
          isActive: staff.isActive,
        };
      }),

    // Get active instructors for class assignment dropdown
    getInstructors: schoolReader
      .query(async ({ctx}) => {
        const { getDb } = await import("./db");
        const { teamMembers } = await import("../drizzle/schema");
        const { eq, and, or, sql } = await import("drizzle-orm");
        
        const db = await getDb();
        if (!db) return { instructors: [] };
        
        // Get active team members who are instructors, coaches, trainers, or assistants
        const instructorRoles = ['instructor', 'coach', 'trainer', 'assistant', 'owner', 'manager'];
        const instructors = await db.select({
          id: teamMembers.id,
          name: teamMembers.name,
          addressAs: teamMembers.addressAs,
          role: teamMembers.role,
          photoUrl: teamMembers.photoUrl,
          email: teamMembers.email,
        }).from(teamMembers).where(
          sql`${teamMembers.organizationId} = ${ctx.access.org} AND ${teamMembers.isActive} = 1 AND ${teamMembers.role} IN ('instructor', 'coach', 'trainer', 'assistant', 'owner', 'manager')`
        );
        
        return {
          instructors: instructors.map(i => ({
            id: i.id,
            name: i.addressAs || i.name,
            fullName: i.name,
            role: i.role.charAt(0).toUpperCase() + i.role.slice(1).replace('_', ' '),
            photoUrl: i.photoUrl || null,
            email: i.email,
          }))
        };
      }),
  }),

  // Mentions are context, not a delivery channel. The former staff inbox
  // accepted an arbitrary team record ID without a verified account binding.
  messaging: router({
    getClassesForMention: schoolReader
      .input(z.object({
        search: z.string().trim().max(120).optional(),
        limit: z.number().int().min(1).max(25).optional().default(5),
      }))
      .query(async ({ ctx, input }) => {
        const { classes } = await import("../drizzle/schema");
        const { like, sql } = await import("drizzle-orm");
        const { db, org } = ctx.access;
        const rows = await db.select({
          id: classes.id,
          name: classes.name,
          schedule: classes.time,
          studentCount: sql<number>`(SELECT COUNT(*) FROM class_enrollments ce INNER JOIN students s ON s.id = ce.studentId WHERE ce.classId = ${classes.id} AND ce.status = 'active' AND s.organizationId = ${org})`,
        }).from(classes).where(and(
          eq(classes.organizationId, org), eq(classes.isActive, 1),
          input.search ? like(classes.name, `%${input.search}%`) : undefined
        )).orderBy(classes.name, classes.id).limit(input.limit);
        return { classes: rows.map(c => ({ ...c, studentCount: Number(c.studentCount) })) };
      }),
  }),

  // CRM Dashboard APIs
  dashboard: router({
    schoolReport,
    getKaiOverview: protectedProcedure.input(z.void()).query(async ({ ctx }) => {
      const { getKaiOverview } = await import("./kaiOverview");
      return getKaiOverview(ctx.currentOrganizationId);
    }),
    stats: orgScopedProcedure.input(z.object({})).query(async ({ ctx }) => {
      const { getDashboardStats } = await import("./db");
      const stats = await getDashboardStats(ctx.currentOrganizationId);
      return stats || {
        total_students: 0,
        monthly_revenue: 0,
        total_leads: 0,
        todays_classes: []
      };
    }),
    
    // Enhanced stats endpoint for Kai with location support
    getStats: protectedProcedure
      .input(z.object({
        locationId: z.number().optional(),
        includeInactive: z.boolean().optional().default(false),
      }))
      .query(async ({ ctx, input }) => {
        const { getDb } = await import("./db");
        const { students, leads, studentAttendance } = await import("../drizzle/schema");
        const { eq, and, count, gte } = await import("drizzle-orm");
        
        const db = await getDb();
        if (!db) throw new Error('Database not available');
        
        const orgId = ctx.currentOrganizationId;
        if (!orgId) {
          return {
            activeStudents: 0,
            totalStudents: 0,
            activeLeads: 0,
            totalLeads: 0,
            attendanceToday: 0,
            atRiskStudents: 0,
          };
        }
        
        // Build base conditions
        const studentBaseCondition = input.locationId
          ? and(eq(students.organizationId, orgId))
          : eq(students.organizationId, orgId);
        
        const leadBaseCondition = input.locationId
          ? and(eq(leads.organizationId, orgId), eq(leads.locationId, input.locationId))
          : eq(leads.organizationId, orgId);
        
        // Count active students
        const activeStudentsResult = await db.select({ count: count() })
          .from(students)
          .where(and(
            studentBaseCondition,
            eq(students.status, 'Active')
          ));
        
        // Count total students
        const totalStudentsResult = await db.select({ count: count() })
          .from(students)
          .where(studentBaseCondition);
        
        // Count active leads (not in 'won' or 'lost' stage)
        const activeLeadsResult = await db.select({ count: count() })
          .from(leads)
          .where(leadBaseCondition);
        
        // Count total leads
        const totalLeadsResult = await db.select({ count: count() })
          .from(leads)
          .where(leadBaseCondition);
        
        // Today's attendance
        const now = new Date();
        const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const todayAttendanceResult = await db.select({ count: count() })
          .from(studentAttendance)
          .innerJoin(students, eq(studentAttendance.studentId, students.id))
          .where(and(
            eq(students.organizationId, orgId),
            gte(studentAttendance.checkedInAt, todayStart.toISOString()),
            eq(studentAttendance.status, 'attended')
          ));
        
        // At-risk students (inactive status)
        const atRiskStudentsResult = await db.select({ count: count() })
          .from(students)
          .where(and(
            studentBaseCondition,
            eq(students.status, 'Inactive')
          ));
        
        console.log('[dashboard.getStats] Query executed', {
          userId: ctx.user.id,
          orgId,
          locationId: input.locationId,
          activeStudents: activeStudentsResult[0]?.count || 0,
          totalStudents: totalStudentsResult[0]?.count || 0,
          activeLeads: activeLeadsResult[0]?.count || 0,
        });
        
        return {
          activeStudents: activeStudentsResult[0]?.count || 0,
          totalStudents: totalStudentsResult[0]?.count || 0,
          activeLeads: activeLeadsResult[0]?.count || 0,
          totalLeads: totalLeadsResult[0]?.count || 0,
          attendanceToday: todayAttendanceResult[0]?.count || 0,
          atRiskStudents: atRiskStudentsResult[0]?.count || 0,
        };
      }),
    
    getLeads: protectedProcedure.input(z.object({})).query(async ({ ctx }) => {
      const { getDb } = await import("./db");
      const { leads } = await import("../drizzle/schema");
      const { eq } = await import("drizzle-orm");
      
      const db = await getDb();
      if (!db) throw new Error('Database not available');
      
      // Get leads filtered by organization for multi-tenancy
      // Users without an organization see empty list (no fake data)
      const orgId = ctx.currentOrganizationId;
      if (!orgId) {
        return []; // No organization = empty list (clean slate for new accounts)
      }
      const allLeads = await db.select().from(leads).where(eq(leads.organizationId, orgId));
      return allLeads;
    }),
  }),

  leadSources: leadSourcesRouter,
  leads: leadsRouter,

  students: router({
    list: orgScopedProcedure
      .query(async ({ ctx }) => {
        const { getDb } = await import("./db");
        const { students } = await import("../drizzle/schema");
        const { eq } = await import("drizzle-orm");
        
        const db = await getDb();
        if (!db) throw new Error('Database not available');
        
        // Get students filtered by organization for multi-tenancy
        // Users without an organization see empty list (no fake data)
        const orgId = ctx.currentOrganizationId;
        if (!orgId) {
          return []; // No organization = empty list (clean slate for new accounts)
        }
        const allStudents = await db.select().from(students).where(eq(students.organizationId, orgId));
        return allStudents;
      }),
    
    // Get single student by ID
    getById: orgScopedProcedure
      .input(z.object({ id: z.number() }))
      .query(async ({ input, ctx }) => {
        const { getDb } = await import("./db");
        const { students } = await import("../drizzle/schema");
        const { eq, and } = await import("drizzle-orm");
        
        const db = await getDb();
        if (!db) throw new Error('Database not available');
        
        const orgId = ctx.currentOrganizationId;
        if (!orgId) {
          return null;
        }
        
        const [student] = await db.select().from(students).where(
          and(
            eq(students.id, input.id),
            eq(students.organizationId, orgId)
          )
        );
        return student || null;
      }),
    
    // Get all students with search support (for mention dropdown, etc.)
    getAll: orgScopedProcedure
      .input(z.object({
        search: z.string().trim().max(120).optional(),
        limit: z.number().int().min(1).max(100).optional().default(10),
      }).optional())
      .query(async ({ input, ctx }) => {
        const { getDb } = await import("./db");
        const { students } = await import("../drizzle/schema");
        const { eq, and, or, like, sql } = await import("drizzle-orm");
        
        const db = await getDb();
        if (!db) return [];
        
        // SECURITY: Require organization ID for multi-tenancy
        const orgId = ctx.currentOrganizationId;
        if (!orgId) {
          return []; // No organization = empty list (data isolation)
        }
        
        // Handle undefined input (when called without parameters)
        const search = input?.search;
        const limit = input?.limit ?? 10;
        
        let result;
        if (search && search.length > 0) {
          const searchPattern = `%${search}%`;
          result = await db.select().from(students).where(
            and(
              eq(students.organizationId, orgId),
              or(
                like(students.firstName, searchPattern),
                like(students.lastName, searchPattern),
                like(students.email, searchPattern)
              )
            )
          ).limit(limit);
        } else {
          result = await db.select().from(students)
            .where(eq(students.organizationId, orgId))
            .limit(limit);
        }
        
        return result;
      }),
    
    lookupByPhone: orgScopedProcedure
      .input(z.object({
        phone: z.string(),
      }))
      .mutation(async ({ input, ctx }) => {
        const { getDb } = await import("./db");
        const { students } = await import("../drizzle/schema");
        const { eq, and } = await import("drizzle-orm");
        
        const db = await getDb();
        if (!db) throw new Error('Database not available');
        
        // Search for student by phone
        const result = await db.select().from(students).where(and(eq(students.organizationId,ctx.currentOrganizationId),eq(students.phone,input.phone.trim()))).limit(1);
        
        if (result.length > 0) {
          return {
            student: result[0]
          };
        }
        
        return {
          student: null,
          message: 'Student not found'
        };
      }),
      
    lookupByEmail: orgScopedProcedure
      .input(z.object({
        email: z.string(),
      }))
      .mutation(async ({ input, ctx }) => {
        const { getDb } = await import("./db");
        const { students } = await import("../drizzle/schema");
        const { eq, and } = await import("drizzle-orm");
        
        const db = await getDb();
        if (!db) throw new Error('Database not available');
        
        // Search for student by email
        const result = await db.select().from(students).where(and(eq(students.organizationId,ctx.currentOrganizationId),eq(students.email,input.email.trim()))).limit(1);
        
        if (result.length > 0) {
          return {
            student: result[0]
          };
        }
        
        return {
          student: null,
          message: 'Student not found'
        };
      }),
      
    searchStudents: orgScopedProcedure
      .input(z.object({
        query: z.string(),
      }))
      .mutation(async ({ input, ctx }) => {
        const { searchStudents } = await import("./db");
        const students = await searchStudents(input.query,ctx.currentOrganizationId);
        
        return {
          students
        };
      }),
    
    stats: orgScopedProcedure.query(async ({ctx})=>{
      const {students}=await import("../drizzle/schema");
      const {sql,eq,count}=await import("drizzle-orm");
      if (!ctx.db) throw new Error("Database unavailable");
      const [stats] = await ctx.db.select({total:count(),
        active:sql<number>`COUNT(CASE WHEN ${students.status} = 'Active' THEN 1 END)`.mapWith(Number),
        newThisMonth:sql<number>`COUNT(CASE WHEN EXTRACT(YEAR_MONTH FROM ${students.createdAt}) = EXTRACT(YEAR_MONTH FROM CURRENT_DATE) THEN 1 END)`.mapWith(Number),
      }).from(students).where(eq(students.organizationId,ctx.currentOrganizationId));
      return {...stats,overdue:null};
    }),

    uploadPhoto: orgScopedProcedure
      .input(z.object({
        base64Data: z.string(), // base64 encoded image data (without data:image prefix)
        mimeType: z.string(), // e.g., 'image/jpeg', 'image/png'
        fileName: z.string().optional(),
      }))
      .mutation(async ({ input, ctx }) => {
        const { storagePut } = await import("./storage");
        
        // Generate unique file key
        const timestamp = Date.now();
        const randomSuffix = Math.random().toString(36).substring(2, 8);
        const extension = input.mimeType.split('/')[1] || 'jpg';
        const fileName = input.fileName || `student-photo-${timestamp}-${randomSuffix}.${extension}`;
        const fileKey = `student-photos/${ctx.user?.openId || 'unknown'}/${fileName}`;
        
        // Convert base64 to buffer
        const buffer = Buffer.from(input.base64Data, 'base64');
        
        // Upload to S3
        const { url } = await storagePut(fileKey, buffer, input.mimeType);
        
        return { url };
      }),
    
    create: orgScopedProcedure
      .input(z.object({
        firstName: z.string().trim().min(1).max(255),
        lastName: z.string().trim().min(1).max(255),
        email: z.string().email().optional().nullable(),
        phone: z.string().trim().max(20).optional().nullable(),
        dateOfBirth: z.string().optional().nullable(), // Accept string date from frontend
        age: z.number().optional().nullable(),
        beltRank: z.string().trim().max(100).optional().nullable(),
        status: z.enum(["Active","Inactive","On Hold"]).optional().nullable(),
        membershipStatus: z.string().optional().nullable(),
        program: z.string().trim().max(100).optional().nullable(),
        programId: z.number().int().positive().optional(),
        leadId: z.number().int().positive().optional(),
        streetAddress: z.string().optional().nullable(),
        city: z.string().optional().nullable(),
        state: z.string().optional().nullable(),
        zipCode: z.string().optional().nullable(),
        latitude: z.string().optional().nullable(),
        longitude: z.string().optional().nullable(),
        photoUrl: z.string().optional().nullable(),
        guardianName: z.string().trim().max(255).optional().nullable(),
        guardianEmail: z.string().email().optional().nullable(),
        guardianPhone: z.string().trim().max(20).optional().nullable(),
        notes: z.string().optional().nullable(),
        tags: z.string().optional().nullable(),
      }))
      .mutation(async ({ input, ctx }) => {
        const { getDb } = await import("./db");
        const { students, programs, programEnrollments } = await import("../drizzle/schema");
        const { geocodeAddress } = await import("./geocoding");
        
        const db = await getDb();
        if (!db) throw new Error('Database not available');
        
        // Get organization ID from context for multi-tenancy
        const orgId = ctx.currentOrganizationId;
        if (!orgId) {
          throw new Error('No organization found. Please complete your account setup.');
        }
        
        // Format date string for database (schema uses mode: 'string' for timestamps)
        let dateOfBirthStr: string | null = null;
        if (input.dateOfBirth) {
          const date = new Date(input.dateOfBirth);
          // Format as MySQL datetime string: YYYY-MM-DD HH:MM:SS
          dateOfBirthStr = date.toISOString().slice(0, 19).replace('T', ' ');
        }
        
        // Use provided coordinates or geocode address if needed
        let latitude: string | null = input.latitude || null;
        let longitude: string | null = input.longitude || null;
        
        // Only geocode if coordinates not provided but address is
        if (!latitude && !longitude && (input.streetAddress || input.city || input.state || input.zipCode)) {
          try {
            const coords = await geocodeAddress({
              streetAddress: input.streetAddress || undefined,
              city: input.city || undefined,
              state: input.state || undefined,
              zipCode: input.zipCode || undefined,
            });
            if (coords) {
              latitude = coords.latitude;
              longitude = coords.longitude;
            }
          } catch (e) {
            console.log('Geocoding failed, continuing without coordinates');
          }
        }
        
        if(input.programId){
          const {eq,and}=await import("drizzle-orm");
          const [program]=await db.select({id:programs.id}).from(programs).where(and(eq(programs.id,input.programId),eq(programs.organizationId,orgId),eq(programs.isActive,1)));
          if(!program)throw new TRPCError({code:"BAD_REQUEST",message:"Choose an active program in this school."});
        }
        return db.transaction(async tx=>{
        if(input.leadId){
          const {leads,leadActivities}=await import("../drizzle/schema");
          const {eq,and}=await import("drizzle-orm");
          const scope=and(eq(leads.id,input.leadId),eq(leads.organizationId,orgId));
          const [lead]=await tx.select({status:leads.status}).from(leads).where(scope).for("update");
          if(!lead)throw new TRPCError({code:"NOT_FOUND",message:"Lead not found."});
          if(lead.status==="Enrolled")throw new TRPCError({code:"CONFLICT",message:"This lead is already marked enrolled."});
          await tx.update(leads).set({status:"Enrolled",stage:"won",nextFollowUpDate:null}).where(scope);
          await tx.insert(leadActivities).values({leadId:input.leadId,type:"status_change",
            title:"Student profile created",previousStatus:lead.status,newStatus:"Enrolled",
            createdById:ctx.user.id,createdByName:ctx.user.name});
        }
        const newStudent = await tx.insert(students).values({
          organizationId: orgId,
          firstName: input.firstName,
          lastName: input.lastName,
          email: input.email || null,
          phone: input.phone || null,
          dateOfBirth: dateOfBirthStr,
          age: input.age || null,
          beltRank: input.beltRank || null,
          status: (input.status as 'Active' | 'Inactive' | 'On Hold') || 'Active',
          membershipStatus: input.membershipStatus || null,
          program: input.program || null,
          streetAddress: input.streetAddress || null,
          city: input.city || null,
          state: input.state || null,
          zipCode: input.zipCode || null,
          latitude: latitude,
          longitude: longitude,
          photoUrl: input.photoUrl || null,
          guardianName: input.guardianName || null,
          guardianEmail: input.guardianEmail || null,
          guardianPhone: input.guardianPhone || null,
        });
        
        if (input.programId) {
          await tx.insert(programEnrollments).values({
            studentId: newStudent[0].insertId,
            programId: input.programId,
            status: 'active',
            enrollmentType: 'instructor_approval',
          });
        }
        return {success:true,id:newStudent[0].insertId};
        });
      }),

    update: orgScopedProcedure
      .input(z.object({
        id: z.number(),
        firstName: z.string().trim().min(1).max(255).optional(),
        lastName: z.string().trim().min(1).max(255).optional(),
        email: z.string().email().optional().nullable(),
        phone: z.string().trim().max(20).optional().nullable(),
        dateOfBirth: z.string().optional().nullable(), // Accept string date from frontend
        age: z.number().optional().nullable(),
        beltRank: z.string().trim().max(100).optional().nullable(),
        status: z.enum(["Active","Inactive","On Hold"]).optional(),
        membershipStatus: z.string().optional().nullable(),
        program: z.string().trim().max(100).optional().nullable(),
        // Address fields
        streetAddress: z.string().optional().nullable(),
        city: z.string().optional().nullable(),
        state: z.string().optional().nullable(),
        zipCode: z.string().optional().nullable(),
        // Geocoded coordinates
        latitude: z.string().optional().nullable(),
        longitude: z.string().optional().nullable(),
        // Parent/Guardian fields
        guardianName: z.string().trim().max(255).optional().nullable(),
        guardianRelationship: z.string().optional().nullable(),
        guardianPhone: z.string().trim().max(20).optional().nullable(),
        guardianEmail: z.string().email().optional().nullable(),
        // Photo URL
        photoUrl: z.string().optional().nullable(),
      }))
      .mutation(async ({ input, ctx }) => {
        const { getDb } = await import("./db");
        const { students } = await import("../drizzle/schema");
        const { eq, and } = await import("drizzle-orm");
        const { geocodeAddress } = await import("./geocoding");
        
        const db = await getDb();
        if (!db) throw new Error('Database not available');
        
        const { id, ...updateData } = input;
        const condition=and(eq(students.id,id),eq(students.organizationId,ctx.currentOrganizationId));
        const [currentStudent]=await db.select().from(students).where(condition);
        if(!currentStudent) throw new TRPCError({code:"NOT_FOUND",message:"Student not found."});
        
        // Filter out undefined values to avoid overwriting with null
        const cleanedData: Record<string, any> = {};
        for (const [key, value] of Object.entries(updateData)) {
          if (value !== undefined) {
            // Preserve the date in the timestamp column’s configured string mode.
            if (key === 'dateOfBirth' && value) {
              cleanedData[key] = new Date(value as string).toISOString().slice(0,19).replace("T"," ");
            } else {
              cleanedData[key] = value;
            }
          }
        }
        
        // Check if address fields are being updated and geocode if needed
        const hasAddressUpdate = 
          updateData.streetAddress !== undefined ||
          updateData.city !== undefined ||
          updateData.state !== undefined ||
          updateData.zipCode !== undefined;
        
        if (hasAddressUpdate) {
          const merged = {...currentStudent,...cleanedData};
          cleanedData.latitude = null;
          cleanedData.longitude = null;
          if (merged.city || merged.zipCode) {
            const coords = await geocodeAddress({
              streetAddress:merged.streetAddress ?? undefined,
              city:merged.city ?? undefined,
              state:merged.state ?? undefined,
              zipCode:merged.zipCode ?? undefined,
            }).catch(()=>null);
            if(coords){
              cleanedData.latitude=coords.latitude;
              cleanedData.longitude=coords.longitude;
            }
          }
        }
        if (Object.keys(cleanedData).length) await db.update(students).set(cleanedData).where(condition);
        return { success: true, geocoded: Boolean(cleanedData.latitude && cleanedData.longitude) };
      }),

    // Compatibility name for legacy callers. Student history is never hard-deleted.
    delete: orgScopedProcedure
      .input(z.object({ id: z.number().int().positive() }))
      .mutation(async ({ input, ctx }) => {
        if (!["owner", "admin"].includes(ctx.organizationRole || "")) {
          throw new TRPCError({code:"FORBIDDEN",message:"Only an owner or administrator can archive a student."});
        }
        if (!ctx.db) throw new TRPCError({code:"INTERNAL_SERVER_ERROR",message:"Database unavailable."});
        const { students } = await import("../drizzle/schema");
        const { eq, and } = await import("drizzle-orm");
        const [result] = await ctx.db.update(students).set({status:"Inactive"})
          .where(and(eq(students.id,input.id),eq(students.organizationId,ctx.currentOrganizationId)));
        if (!result.affectedRows) throw new TRPCError({code:"NOT_FOUND",message:"Student not found."});
        return { success: true, archived: true };
      }),

    // Add a note to a student's profile
    addNote: orgScopedProcedure
      .input(z.object({
        studentId: z.number(),
        content: z.string().trim().min(1).max(15000),
        noteType: z.enum(['manual', 'extraction', 'action_item', 'follow_up']).default('manual'),
        priority: z.enum(['low', 'medium', 'high']).optional(),
        sourceConversationId: z.number().optional(),
      }))
      .mutation(async ({ input, ctx }) => {
        const { getDb } = await import("./db");
        const { studentNotes, students } = await import("../drizzle/schema");
        const { eq, and } = await import("drizzle-orm");
        
        const db = await getDb();
        if (!db) throw new Error('Database not available');
        
        // Verify student exists
        const orgId=ctx.currentOrganizationId;
        if(!orgId)throw new Error('No organization context');
        const student = await db.select().from(students).where(and(eq(students.id,input.studentId),eq(students.organizationId,orgId))).limit(1);
        if (student.length === 0) {
          throw new Error('Student not found');
        }
        
        // Insert the note
        const result = await db.insert(studentNotes).values({
          studentId: input.studentId,
          content: input.content,
          noteType: input.noteType,
          isPinned: input.priority === "high" ? 1 : 0,
          createdBy: ctx.user.id,
          createdByName: ctx.user.name || 'Unknown',

        });
        
        return { 
          success: true, 
          noteId: result[0].insertId,
          studentName: `${student[0].firstName} ${student[0].lastName}`
        };
      }),
    
    // Get notes for a student
    getNotes: orgScopedProcedure
      .input(z.object({
        studentId: z.number(),
      }))
      .query(async ({ input,ctx }) => {
        const { getDb } = await import("./db");
        const { studentNotes,students } = await import("../drizzle/schema");
        const { eq, desc, and } = await import("drizzle-orm");
        
        const db = await getDb();
        if (!db) throw new Error('Database not available');
        
        const orgId=ctx.currentOrganizationId;if(!orgId)throw new Error('No organization context');
        const [student]=await db.select({id:students.id}).from(students).where(and(eq(students.id,input.studentId),eq(students.organizationId,orgId))).limit(1);
        if(!student)throw new Error('Student not found');
        const notes = await db.select()
          .from(studentNotes)
          .where(eq(studentNotes.studentId, input.studentId))
          .orderBy(desc(studentNotes.isPinned),desc(studentNotes.createdAt),desc(studentNotes.id));
        
        return notes;
      }),
    
    // Mark a note as completed
    completeNote: orgScopedProcedure
      .input(z.object({
        noteId: z.number(),
        isCompleted: z.boolean(),
      }))
      .mutation(async ({ input,ctx }) => {
        const { getDb } = await import("./db");
        const { studentNotes,students } = await import("../drizzle/schema");
        const { eq, and } = await import("drizzle-orm");
        
        const db = await getDb();
        if (!db) throw new Error('Database not available');
        
        const orgId=ctx.currentOrganizationId;if(!orgId)throw new Error('No organization context');
        const [note]=await db.select({id:studentNotes.id,noteType:studentNotes.noteType}).from(studentNotes).innerJoin(students,eq(studentNotes.studentId,students.id)).where(and(eq(studentNotes.id,input.noteId),eq(students.organizationId,orgId))).limit(1);
        if(!note)throw new Error('Note not found');
        // The notes table stores a 20-character noteType, not isCompleted/completedAt.
        const kind=note.noteType.replace(/_done$/,"");
        if(!["follow_up","action_item"].includes(kind))throw new TRPCError({code:"BAD_REQUEST",message:"Only tasks can be marked complete."});
        await db.update(studentNotes)
          .set({noteType:input.isCompleted?kind+"_done":kind})
          .where(eq(studentNotes.id, input.noteId));

        return { success: true };
      }),
    
    // Enhanced Students Dashboard Procedures
    
    // Get students with pagination, search, and filters
    getListWithFilters: orgScopedProcedure
      .input(z.object({
        page: z.number().int().positive().default(1),
        limit: z.number().int().positive().max(500).default(20),
        search: z.string().optional(),
        status: z.string().optional(),
        program: z.string().optional(),
        beltRank: z.string().optional(),
        sortBy: z.enum(['name', 'enrollment', 'lastContact', 'status']).optional().default('name'),
        sortOrder: z.enum(['asc', 'desc']).optional().default('asc'),
      }))
      .query(async ({ input, ctx }) => {
        const { getDb } = await import("./db");
        const { students, studentAttendance } = await import("../drizzle/schema");
        const { eq, and, or, like, sql, desc, asc, isNull } = await import("drizzle-orm");
        
        const db = await getDb();
        if (!db) throw new Error('Database not available');
        
        const orgId = ctx.currentOrganizationId;
        console.log('[getListWithFilters] Query with orgId:', orgId, 'user:', ctx.user?.id);
        
        // Never expose other organizations' rosters if active tenant context is absent.
        if (!orgId) return { students: [], total: 0 };
        const conditions: any[] = [eq(students.organizationId, orgId)];
        const cutoff = new Date(Date.now() - 14 * 86400000).toISOString().slice(0,19).replace('T',' ');
        const lastAttendance = sql<string|null>`(SELECT MAX(${studentAttendance.classDate}) FROM ${studentAttendance} WHERE ${studentAttendance.studentId} = ${students.id} AND ${studentAttendance.status} = 'attended')`;
        const riskCondition = sql`(${students.status} = 'Active' AND COALESCE(${lastAttendance}, ${students.createdAt}) <= ${cutoff})`;
        
        if (input.search) {
          const searchPattern = `%${input.search}%`;
          conditions.push(
            or(
              like(students.firstName, searchPattern),
              like(students.lastName, searchPattern),
              sql`CONCAT(${students.firstName}, ' ', ${students.lastName}) LIKE ${searchPattern}`,
              like(students.email, searchPattern),
              like(students.phone, searchPattern)
            )
          );
        }
        
        if (input.status === 'At Risk') {
          conditions.push(riskCondition);
        } else if (input.status) {
          conditions.push(eq(students.status, input.status as 'Active'|'Inactive'|'On Hold'));
        }
        
        if (input.program === '__unassigned__') {
          conditions.push(or(isNull(students.program),eq(students.program,'')));
        } else if (input.program) {
          conditions.push(eq(students.program, input.program));
        }
        
        if (input.beltRank === '__unranked__') {
          conditions.push(or(isNull(students.beltRank),eq(students.beltRank,'')));
        } else if (input.beltRank) {
          conditions.push(eq(students.beltRank, input.beltRank));
        }
        
        const [totals] = await db.select({ count: sql<number>`COUNT(*)`.mapWith(Number) })
          .from(students).where(and(...conditions));
        const total = totals?.count ?? 0;
        const sortColumn = input.sortBy==="enrollment"?students.createdAt:input.sortBy==="status"?students.status:students.firstName;
        const sortFn = input.sortOrder === 'desc' ? desc : asc;
        
        // Get paginated results
        const offset = (input.page - 1) * input.limit;
        const query = db.select({
          id: students.id,
          firstName: students.firstName,
          lastName: students.lastName,
          email: students.email,
          phone: students.phone,
          dateOfBirth: students.dateOfBirth,
          age: students.age,
          beltRank: students.beltRank,
          status: students.status,
          membershipStatus: students.membershipStatus,
          createdAt: students.createdAt,
          updatedAt: students.updatedAt,
          photoUrl: students.photoUrl,
          program: students.program,
          streetAddress: students.streetAddress,
          city: students.city,
          state: students.state,
          zipCode: students.zipCode,
          latitude: students.latitude,
          longitude: students.longitude,
          guardianName: students.guardianName,
          guardianRelationship: students.guardianRelationship,
          guardianPhone: students.guardianPhone,
          guardianEmail: students.guardianEmail,
          organizationId: students.organizationId,
          // Keep the student ID qualified inside the attendance subquery.
          lastAttendedAt: sql<string|null>`${lastAttendance}`,
          atRisk: sql<number>`CASE WHEN ${riskCondition} THEN 1 ELSE 0 END`,
        }).from(students).where(and(...conditions));
        const result = await query
          .orderBy(sortFn(sortColumn), asc(students.id))
          .limit(input.limit)
          .offset(offset);
        
        return { students: result.map(row=>({...row,atRisk:Boolean(Number(row.atRisk))})), total:Number(total) };
      }),
    
    // Get student analytics and KPI metrics
    getAnalytics: orgScopedProcedure
      .input(z.void())
      .query(async ({ ctx }) => {
        const { getDb } = await import("./db");
        const { students, studentAttendance } = await import("../drizzle/schema");
        const { eq, and, count, sql } = await import("drizzle-orm");
        
        const db = await getDb();
        if (!db) throw new Error('Database not available');
        
        const orgId = ctx.currentOrganizationId;
        console.log('[Analytics] Query with orgId:', orgId);
        
        // If no orgId, return empty analytics
        if (!orgId) {
          console.log('[Analytics] No orgId, returning empty analytics');
          return {
            total: 0,
            active: 0,
            atRisk: 0,
            inactive: 0,
            pending: 0,
            statusBreakdown: [],
            programBreakdown: [],
            beltBreakdown: [],
          };
        }
        
        try {
          // Get student counts by status
          const statusCounts = await db.select({
            status: students.status,
            count: count().as('count')
          })
          .from(students)
          .where(eq(students.organizationId, orgId))
          .groupBy(students.status);
          
          // Get total students
          const totalResult = await db.select({ count: count().as('count') })
            .from(students)
            .where(eq(students.organizationId, orgId));
          
          const total = Number(totalResult[0]?.count || 0);
          
          // Get active students
          const activeResult = await db.select({ count: count().as('count') })
            .from(students)
            .where(and(
              eq(students.organizationId, orgId),
              eq(students.status, 'Active')
            ));
          
          const active = Number(activeResult[0]?.count || 0);
          
          // At-risk is calculated from recorded attendance, not a nonexistent status enum.
          const cutoff = new Date(Date.now() - 14 * 86400000).toISOString().slice(0,19).replace('T',' ');
          const lastAttendance = sql`(SELECT MAX(${studentAttendance.classDate}) FROM ${studentAttendance} WHERE ${studentAttendance.studentId} = ${students.id} AND ${studentAttendance.status} = 'attended')`;
          const atRiskResult = await db.select({ count: count().as('count') })
            .from(students)
            .where(and(eq(students.organizationId,orgId),eq(students.status,'Active'),sql`COALESCE(${lastAttendance}, ${students.createdAt}) <= ${cutoff}`));
          
          const atRisk = Number(atRiskResult[0]?.count || 0);
          
          // Get inactive students
          const inactiveResult = await db.select({ count: count().as('count') })
            .from(students)
            .where(and(
              eq(students.organizationId, orgId),
              eq(students.status, 'Inactive')
            ));
          
          const inactive = Number(inactiveResult[0]?.count || 0);
          
          // Get pending/trial students
          const pendingResult = await db.select({ count: count().as('count') })
            .from(students)
            .where(and(
              eq(students.organizationId, orgId),
              eq(students.status, 'On Hold')
            ));
          
          const pending = Number(pendingResult[0]?.count || 0);
          
          const [programBreakdown,beltBreakdown] = await Promise.all([
            db.select({label:students.program,count:count()}).from(students).where(eq(students.organizationId,orgId)).groupBy(students.program),
            db.select({label:students.beltRank,count:count()}).from(students).where(eq(students.organizationId,orgId)).groupBy(students.beltRank),
          ]);
          console.log('[Analytics] Results:', { total, active, atRisk, inactive, pending, orgId });
          
          return {
            total,
            active,
            atRisk,
            inactive,
            pending,
            statusBreakdown: statusCounts,
            programBreakdown,
            beltBreakdown,
          };
        } catch (error) {
          console.error('[Analytics] Error querying analytics:', error);
          throw error;
        }
      }),
    
    // The old saved-membership table was dropped in migration 0059.
    getBySegment: orgScopedProcedure.query(() => {
      throw new TRPCError({code:"NOT_IMPLEMENTED",message:"Saved segments were retired. Use the student roster filters instead."});
    }),

    // Upload photo and save to student record
    // NOTE: Photos are stored as base64 data URLs directly in the database
    // because the S3/CloudFront storage doesn't support public access.
    // This approach works well for profile photos which are typically small (<500KB after compression)
    uploadPhotoToStudent: orgScopedProcedure
      .input(z.object({
        studentId: z.number(),
        base64Data: z.string(), // base64 encoded image data (without data:image prefix)
        mimeType: z.string(), // e.g., 'image/jpeg', 'image/png', 'image/heic'
      }))
      .mutation(async ({ input, ctx }) => {
        const { getDb } = await import("./db");
        const { students } = await import("../drizzle/schema");
        const { eq, and } = await import("drizzle-orm");
        
        const db = await getDb();
        if (!db) throw new Error('Database not available');
        
        const orgId = ctx.currentOrganizationId;
        if (!orgId) {
          throw new Error('No organization context found');
        }
        
        // Verify student exists and belongs to user's organization
        const [student] = await db.select().from(students).where(
          and(eq(students.id,input.studentId),eq(students.organizationId,orgId))
        );
        if (!student || student.organizationId !== orgId) {
          throw new Error('Student not found or does not belong to your organization');
        }
        
        // Validate MIME type
        const validMimeTypes = ['image/jpeg', 'image/png', 'image/heic', 'image/heif', 'image/webp'];
        if (!validMimeTypes.includes(input.mimeType)) {
          throw new Error('Invalid image format. Supported formats: JPG, PNG, HEIC, WebP');
        }
        
        // Validate base64 data size (max 2MB for profile photos)
        const maxSizeBytes = 2 * 1024 * 1024; // 2MB
        const estimatedSize = Math.ceil(input.base64Data.length * 0.75); // base64 is ~33% larger than binary
        if (estimatedSize > maxSizeBytes) {
          throw new Error('Photo is too large. Maximum size is 2MB. Please use a smaller image or reduce quality.');
        }
        
        // Create data URL from base64 data
        // Use image/jpeg for HEIC/HEIF since the frontend converts them to JPEG
        const effectiveMimeType = input.mimeType.includes('heic') || input.mimeType.includes('heif') 
          ? 'image/jpeg' 
          : input.mimeType;
        const dataUrl = `data:${effectiveMimeType};base64,${input.base64Data}`;
        
        // Update student record with data URL
        await db.update(students).set({ photoUrl: dataUrl }).where(and(eq(students.id,input.studentId),eq(students.organizationId,orgId)));
        
        console.log(`[Photo Upload] Student ${input.studentId}: Photo saved as data URL (${Math.round(estimatedSize / 1024)}KB)`);
        
        return { success: true, url: dataUrl, photoUrl: dataUrl };
      }),
    
    // Remove photo from student (revert to initials)
    removePhoto: orgScopedProcedure
      .input(z.object({
        studentId: z.number(),
      }))
      .mutation(async ({ input, ctx }) => {
        const { getDb } = await import("./db");
        const { students } = await import("../drizzle/schema");
        const { eq, and } = await import("drizzle-orm");
        
        const db = await getDb();
        if (!db) throw new Error('Database not available');
        
        const orgId = ctx.currentOrganizationId;
        if (!orgId) {
          throw new Error('No organization context found');
        }
        
        // Verify student exists and belongs to user's organization
        const [student] = await db.select().from(students).where(and(eq(students.id,input.studentId),eq(students.organizationId,orgId)));
        if (!student || student.organizationId !== orgId) {
          throw new Error('Student not found or does not belong to your organization');
        }
        
        // Remove photo URL
        await db.update(students).set({ photoUrl: null }).where(and(eq(students.id,input.studentId),eq(students.organizationId,orgId)));
        
        return { success: true };
      }),
    
    // Get student detail with related data
    getDetail: orgScopedProcedure
      .input(z.object({ id: z.number() }))
      .output(z.union([
        z.object({
          student: z.any(),
          attendance: z.array(z.any()),
          lastContact: z.any().nullable(),
          tuition: z.array(z.any()),
        }),
        z.null(),
      ]))
      .query(async ({ input, ctx }) => {
        const { getDb } = await import("./db");
        const { students, studentAttendance, studentContacts, studentTuition } = await import("../drizzle/schema");
        const { eq, and, desc } = await import("drizzle-orm");
        
        const db = await getDb();
        if (!db) throw new Error('Database not available');
        
        const orgId = ctx.currentOrganizationId;
        if (!orgId) return null;
        
        console.log('[getDetail] Query started - studentId:', input.id, 'orgId:', orgId);
        
        try {
          // Get student - explicitly select columns to avoid case sensitivity issues
          console.log('[getDetail] Fetching student...');
          const [student] = await db.select({
            id: students.id,
            firstName: students.firstName,
            lastName: students.lastName,
            email: students.email,
            phone: students.phone,
            dateOfBirth: students.dateOfBirth,
            age: students.age,
            beltRank: students.beltRank,
            status: students.status,
            membershipStatus: students.membershipStatus,
            createdAt: students.createdAt,
            updatedAt: students.updatedAt,
            photoUrl: students.photoUrl,
            program: students.program,
            streetAddress: students.streetAddress,
            city: students.city,
            state: students.state,
            zipCode: students.zipCode,
            latitude: students.latitude,
            longitude: students.longitude,
            guardianName: students.guardianName,
            guardianRelationship: students.guardianRelationship,
            guardianPhone: students.guardianPhone,
            guardianEmail: students.guardianEmail,
            organizationId: students.organizationId,
          })
            .from(students)
            .where(and(
              eq(students.id, input.id),
              eq(students.organizationId, orgId)
            ));
          console.log('[getDetail] Student found:', !!student);
          
          if (!student) {
            console.log('[getDetail] Student not found for id:', input.id);
            return null;
          }
          
          // Get attendance - with error handling
          let attendance: (typeof studentAttendance.$inferSelect)[] = [];
          try {
            attendance = await db.select()
              .from(studentAttendance)
              .where(eq(studentAttendance.studentId, input.id))
              .orderBy(desc(studentAttendance.classDate))
              .limit(10);
          } catch (err) {
            console.warn('[getDetail] Failed to fetch attendance:', err);
          }
          
          // Get last contact - with error handling
          let lastContact = null;
          try {
            const contacts = await db.select()
              .from(studentContacts)
              .where(eq(studentContacts.studentId, input.id))
              .orderBy(desc(studentContacts.contactDate))
              .limit(1);
            lastContact = contacts[0] || null;
          } catch (err) {
            console.warn('[getDetail] Failed to fetch contacts:', err);
          }
          
          // Get tuition - with error handling
          let tuition: (typeof studentTuition.$inferSelect)[] = [];
          try {
            tuition = await db.select()
              .from(studentTuition)
              .where(eq(studentTuition.studentId, input.id))
              .orderBy(desc(studentTuition.dueDate));
          } catch (err) {
            console.warn('[getDetail] Failed to fetch tuition:', err);
          }
          
          const result = {
            student,
            attendance: attendance || [],
            lastContact: lastContact || null,
            tuition: tuition || [],
          };
          console.log('[getDetail] Procedure completed successfully');
          return result;
        } catch (error) {
          console.error('[getDetail] Error fetching student detail:', error);
          throw error;
        }
      }),
    
    // Migration 0059 retired deletion requests. Do not accept passwords,
    // process payments, or delete student records through legacy clients.
    requestDeletion: orgScopedProcedure.mutation(retiredDeletion),
    listDeletionRequests: orgScopedProcedure.query(retiredDeletion),
    approveDeletion: orgScopedProcedure.mutation(retiredDeletion),
    denyDeletion: orgScopedProcedure.mutation(retiredDeletion),

  }),

  kai: router({
    // Get all conversations for the current user (excludes soft-deleted)
    getConversations: orgScopedProcedure
      .input(z.void())
      .query(async ({ ctx }) => {
        const { getDb } = await import("./db");
        const { kaiConversations } = await import("../drizzle/schema");
        const { eq, desc, and, isNull } = await import("drizzle-orm");
        
        const db = await getDb();
        if (!db) throw new Error("Database not available");
        
        
        // Filter out soft-deleted conversations (deletedAt is null)
        const conversations = await db.select()
          .from(kaiConversations)
          .where(and(
            eq(kaiConversations.userId, ctx.user.id), eq(kaiConversations.organizationId, ctx.currentOrganizationId),
            isNull(kaiConversations.deletedAt)
          ))
          .orderBy(desc(kaiConversations.lastMessageAt));
        
        return conversations;
      }),

    // Get messages for a specific conversation
    getMessages: orgScopedProcedure
      .input(z.object({ conversationId: z.number().positive() }))
      .query(async ({ input, ctx }) => {
        const { getDb } = await import("./db");
        const { kaiConversations, kaiMessages } = await import("../drizzle/schema");
        const { eq, and, desc, isNull } = await import("drizzle-orm");
        const { TRPCError } = await import("@trpc/server");
        
        const db = await getDb();
        if (!db) throw new Error("Database not available");
        
        try {
          // Verify user owns this conversation
          const [conversation] = await db.select()
            .from(kaiConversations)
            .where(and(
              eq(kaiConversations.id, input.conversationId),
              eq(kaiConversations.userId, ctx.user.id), eq(kaiConversations.organizationId, ctx.currentOrganizationId)
            ))
            .limit(1);
          
          if (!conversation) {
            throw new TRPCError({
              code: 'NOT_FOUND',
              message: 'Conversation not found',
            });
          }
          
          // Select all columns from kaiMessages (Drizzle will handle schema mapping)
          // CRITICAL: Filter out deleted messages
          const messages = await db.select()
            .from(kaiMessages)
            .where(and(
              eq(kaiMessages.conversationId, input.conversationId),
              isNull(kaiMessages.deletedAt)
            ))
            .orderBy(kaiMessages.createdAt);
          
          return messages;
        } catch (error) {
          console.error('[kai.getMessages] Error:', error);
          if (error instanceof TRPCError) throw error;
          throw new TRPCError({
            code: 'INTERNAL_SERVER_ERROR',
            message: `Failed to fetch messages: ${error instanceof Error ? error.message : String(error)}`,
          });
        }
      }),

    // Create a new conversation
    createConversation: orgScopedProcedure
      .input(z.object({
        title: z.string().optional(),
      }).nullish())
      .mutation(async ({ input, ctx }) => {
        const { getDb } = await import("./db");
        const { kaiConversations } = await import("../drizzle/schema");
        const { TRPCError } = await import("@trpc/server");
        
        const db = await getDb();
        if (!db) throw new Error("Database not available");
        
        // Ensure organizationId is always present
        if (!ctx.currentOrganizationId) {
          throw new TRPCError({
            code: 'UNAUTHORIZED',
            message: 'No organization context. Please select an organization first.',
          });
        }
        
        try {
          const payload: typeof kaiConversations.$inferInsert = {
            organizationId: ctx.currentOrganizationId,
            userId: ctx.user.id,
            title: input?.title || "New Conversation",
            preview: null,
            threadType: "kai_direct",
            status: "active",
            category: "kai",
            priority: "neutral",
            lastMessageAt:new Date().toISOString(),
            participantIds: JSON.stringify([ctx.user.id]),
          };
          
          
          const [result] = await db.insert(kaiConversations).values(payload);
          
          return { id: result.insertId };
        } catch (error: any) {
          console.error('[kai.createConversation] Database error:', {
            message: error?.message,
            code: error?.code,
            errno: error?.errno,
            sqlState: error?.sqlState,
            sql: error?.sql,
            stack: error?.stack,
          });
          
          throw new TRPCError({
            code: 'INTERNAL_SERVER_ERROR',
            message: `Failed to create conversation: ${error?.message || 'Unknown error'}`,
            cause: error,
          });
        }
      }),

    // Add a message to a conversation
    addMessage: orgScopedProcedure
      .input(z.object({
        conversationId: z.number(),
        role: z.enum(["user", "assistant", "system"]),
        content: z.string(),
        metadata: z.string().optional(),
      }))
      .mutation(async ({ input, ctx }) => {
        const { getDb } = await import("./db");
        const { kaiConversations, kaiMessages } = await import("../drizzle/schema");
        const { eq, and } = await import("drizzle-orm");
        const { TRPCError } = await import("@trpc/server");

        
        const db = await getDb();
        if (!db) throw new Error("Database not available");
        
        
        try {
          // Verify user owns this conversation - use select() with proper column selection
          const conversations = await db.select({
            id: kaiConversations.id,
            organizationId: kaiConversations.organizationId,
            userId: kaiConversations.userId,
            title: kaiConversations.title,
            preview: kaiConversations.preview,
            lastMessageAt: kaiConversations.lastMessageAt,
          })
            .from(kaiConversations)
            .where(and(
              eq(kaiConversations.id, input.conversationId),
              eq(kaiConversations.userId, ctx.user.id), eq(kaiConversations.organizationId, ctx.currentOrganizationId)
            ))
            .limit(1);
          
          const conversation = conversations[0];
          if (!conversation) {
            console.error('[kai.addMessage] Conversation not found for id:', input.conversationId, 'userId:', ctx.user.id);
            throw new TRPCError({
              code: 'NOT_FOUND',
              message: 'Conversation not found or you do not have access to it',
            });
          }
          
          
          // Insert the message with explicit organizationId from conversation
          const [result] = await db.insert(kaiMessages).values({
            conversationId: input.conversationId,
            organizationId: conversation.organizationId,
            role: input.role,
            content: input.content,
            metadata: input.metadata,
          });
          
          
          // Update conversation with preview and timestamp
          const preview = input.content.substring(0, 200);
          const updateData: any = {
            preview,
            lastMessageAt:new Date().toISOString(),
          };
          
          // Auto-update title from first user message if still "New Conversation"
          if (conversation.title === "New Conversation" && input.role === "user") {
            updateData.title = input.content.substring(0, 50) + (input.content.length > 50 ? "..." : "");
          }
          
          await db.update(kaiConversations)
            .set(updateData)
            .where(eq(kaiConversations.id, input.conversationId));
          
          return { id: result.insertId };
        } catch (error) {
          console.error('[kai.addMessage] Error:', error);
          if (error instanceof TRPCError) throw error;
          throw new TRPCError({
            code: 'INTERNAL_SERVER_ERROR',
            message: `Failed to save message: ${error instanceof Error ? error.message : String(error)}`,
          });
        }
      }),

    // Update conversation (title, status, category, priority)
    updateConversation: orgScopedProcedure
      .input(z.object({
        id: z.number(),
        title: z.string().optional(),
        status: z.enum(["active", "archived"]).optional(),
        category: z.enum(["kai", "growth", "billing", "operations", "general"]).optional(),
        priority: z.enum(["neutral", "attention", "urgent"]).optional(),
      }))
      .mutation(async ({ input, ctx }) => {
        const { getDb } = await import("./db");
        const { kaiConversations } = await import("../drizzle/schema");
        const { eq, and } = await import("drizzle-orm");
        
        const db = await getDb();
        if (!db) throw new Error("Database not available");
        
        const { id, ...updates } = input;
        
        await db.update(kaiConversations)
          .set(updates)
          .where(and(
            eq(kaiConversations.id, id),
            eq(kaiConversations.userId, ctx.user.id), eq(kaiConversations.organizationId, ctx.currentOrganizationId)
          ));
        
        return { success: true };
      }),

    // Soft-delete a conversation (sets deletedAt timestamp)
    deleteConversation: orgScopedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input, ctx }) => {
        const { getDb } = await import("./db");
        const { kaiConversations } = await import("../drizzle/schema");
        const { eq, and, isNull } = await import("drizzle-orm");
        
        const db = await getDb();
        if (!db) throw new Error("Database not available");
        
        // Verify user owns this conversation and it's not already deleted
        const [conversation] = await db.select()
          .from(kaiConversations)
          .where(and(
            eq(kaiConversations.id, input.id),
            eq(kaiConversations.userId, ctx.user.id), eq(kaiConversations.organizationId, ctx.currentOrganizationId),
            isNull(kaiConversations.deletedAt)
          ))
          .limit(1);
        
        if (!conversation) {
          throw new Error("Conversation not found or already deleted");
        }
        
        // Soft-delete by setting deletedAt timestamp
        await db.update(kaiConversations)
          .set({ deletedAt:new Date().toISOString() })
          .where(and(
            eq(kaiConversations.id, input.id),
            eq(kaiConversations.userId, ctx.user.id), eq(kaiConversations.organizationId, ctx.currentOrganizationId)
          ));
        
        return { success: true, id: input.id };
      }),

    // Archive a conversation (sets status to 'archived')
    archiveConversation: orgScopedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input, ctx }) => {
        const { getDb } = await import("./db");
        const { kaiConversations } = await import("../drizzle/schema");
        const { eq, and, isNull } = await import("drizzle-orm");
        
        const db = await getDb();
        if (!db) throw new Error("Database not available");
        
        // Verify user owns this conversation and it's not deleted
        const [conversation] = await db.select()
          .from(kaiConversations)
          .where(and(
            eq(kaiConversations.id, input.id),
            eq(kaiConversations.userId, ctx.user.id), eq(kaiConversations.organizationId, ctx.currentOrganizationId),
            isNull(kaiConversations.deletedAt)
          ))
          .limit(1);
        
        if (!conversation) {
          throw new Error("Conversation not found or deleted");
        }
        
        // Archive by setting archivedAt timestamp
        await db.update(kaiConversations)
          .set({ archivedAt:new Date().toISOString() })
          .where(and(
            eq(kaiConversations.id, input.id),
            eq(kaiConversations.userId, ctx.user.id), eq(kaiConversations.organizationId, ctx.currentOrganizationId)
          ));
        
        return { success: true, id: input.id };
      }),

    // Unarchive a conversation (sets status back to 'active')
    unarchiveConversation: orgScopedProcedure
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input, ctx }) => {
        const { getDb } = await import("./db");
        const { kaiConversations } = await import("../drizzle/schema");
        const { eq, and, isNull } = await import("drizzle-orm");
        
        const db = await getDb();
        if (!db) throw new Error("Database not available");
        
        // Verify user owns this conversation and it's not deleted
        const [conversation] = await db.select()
          .from(kaiConversations)
          .where(and(
            eq(kaiConversations.id, input.id),
            eq(kaiConversations.userId, ctx.user.id), eq(kaiConversations.organizationId, ctx.currentOrganizationId),
            isNull(kaiConversations.deletedAt)
          ))
          .limit(1);
        
        if (!conversation) {
          throw new Error("Conversation not found or deleted");
        }
        
        // Unarchive by clearing archivedAt timestamp
        await db.update(kaiConversations)
          .set({ archivedAt: null })
          .where(and(
            eq(kaiConversations.id, input.id),
            eq(kaiConversations.userId, ctx.user.id), eq(kaiConversations.organizationId, ctx.currentOrganizationId)
          ));
        
        return { success: true, id: input.id };
      }),

    // Rename a conversation
    renameConversation: orgScopedProcedure
      .input(z.object({ id: z.number(), title: z.string().min(1).max(500) }))
      .mutation(async ({ input, ctx }) => {
        const { getDb } = await import("./db");
        const { kaiConversations } = await import("../drizzle/schema");
        const { eq, and, isNull } = await import("drizzle-orm");
        
        const db = await getDb();
        if (!db) throw new Error("Database not available");
        
        // Verify user owns this conversation and it's not deleted
        const [conversation] = await db.select()
          .from(kaiConversations)
          .where(and(
            eq(kaiConversations.id, input.id),
            eq(kaiConversations.userId, ctx.user.id), eq(kaiConversations.organizationId, ctx.currentOrganizationId),
            isNull(kaiConversations.deletedAt)
          ))
          .limit(1);
        
        if (!conversation) {
          throw new Error("Conversation not found or deleted");
        }
        
        // Update the title
        await db.update(kaiConversations)
          .set({ title: input.title.trim() })
          .where(and(
            eq(kaiConversations.id, input.id),
            eq(kaiConversations.userId, ctx.user.id), eq(kaiConversations.organizationId, ctx.currentOrganizationId)
          ));
        
        return { success: true, id: input.id, title: input.title.trim() };
      }),

    // Summarize a conversation using AI
    summarizeConversation: orgScopedProcedure
      .input(z.object({ conversationId: z.number() }))
      .mutation(async ({ input, ctx }) => {
        const { getDb } = await import("./db");
        const { kaiConversations, kaiMessages } = await import("../drizzle/schema");
        const { eq, and, isNull } = await import("drizzle-orm");
        const { invokeLLM } = await import("./_core/llm");
        
        const db = await getDb();
        if (!db) throw new Error("Database not available");
        
        // Verify user owns this conversation
        const [conversation] = await db.select()
          .from(kaiConversations)
          .where(and(
            eq(kaiConversations.id, input.conversationId),
            eq(kaiConversations.userId, ctx.user.id), eq(kaiConversations.organizationId, ctx.currentOrganizationId),
            isNull(kaiConversations.deletedAt)
          ))
          .limit(1);
        
        if (!conversation) {
          throw new Error("Conversation not found");
        }
        
        // Get all messages in the conversation
        const messages = await db.select()
          .from(kaiMessages)
          .where(and(eq(kaiMessages.conversationId, input.conversationId), isNull(kaiMessages.deletedAt)))
          .orderBy(kaiMessages.createdAt);
        
        if (messages.length === 0) {
          throw new Error("No messages to summarize");
        }
        
        // Format messages for LLM
        const messageHistory = messages.map(m => `${m.role === 'user' ? 'User' : 'Kai'}: ${m.content}`).join('\n\n');
        
        // Generate summary using LLM
        const response = await invokeLLM({
          messages: [
            {
              role: 'system',
              content: `You are an executive assistant for a martial arts dojo. Generate a concise executive summary of the following conversation. Focus on:
- Key topics discussed
- Important decisions or conclusions
- Action items mentioned
- Any concerns or issues raised

Format the summary with clear sections and bullet points where appropriate. Keep it professional and actionable.`
            },
            {
              role: 'user',
              content: `Please summarize this conversation:\n\n${messageHistory}`
            }
          ]
        });
        
        const summary = response.choices[0]?.message?.content || 'Unable to generate summary';
        
        // Save summary as a Kai message in the conversation
        const [savedMessage] = await db.insert(kaiMessages).values({
          conversationId: input.conversationId,
          role: 'assistant',
          content: `## 📋 Conversation Summary\n\n${summary}`,
          metadata: JSON.stringify({ type: 'summary', generatedAt:new Date().toISOString() })
        });
        
        // Update conversation last message
        await db.update(kaiConversations)
          .set({ 
            preview: 'Conversation Summary generated',
            lastMessageAt:new Date().toISOString()
          })
          .where(eq(kaiConversations.id, input.conversationId));
        
        return { 
          success: true, 
          summary,
          messageId: savedMessage.insertId
        };
      }),

    // Extract structured data from a conversation using AI
    extractConversation: orgScopedProcedure
      .input(z.object({ conversationId: z.number() }))
      .mutation(async ({ input, ctx }) => {
        const { getDb } = await import("./db");
        const { kaiConversations, kaiMessages } = await import("../drizzle/schema");
        const { eq, and, isNull } = await import("drizzle-orm");
        const { invokeLLM } = await import("./_core/llm");
        
        const db = await getDb();
        if (!db) throw new Error("Database not available");
        
        // Verify user owns this conversation
        const [conversation] = await db.select()
          .from(kaiConversations)
          .where(and(
            eq(kaiConversations.id, input.conversationId),
            eq(kaiConversations.userId, ctx.user.id), eq(kaiConversations.organizationId, ctx.currentOrganizationId),
            isNull(kaiConversations.deletedAt)
          ))
          .limit(1);
        
        if (!conversation) {
          throw new Error("Conversation not found");
        }
        
        // Get all messages in the conversation
        const messages = await db.select()
          .from(kaiMessages)
          .where(and(eq(kaiMessages.conversationId, input.conversationId), isNull(kaiMessages.deletedAt)))
          .orderBy(kaiMessages.createdAt);
        
        if (messages.length === 0) {
          throw new Error("No messages to extract from");
        }
        
        // Format messages for LLM
        const messageHistory = messages.map(m => `${m.role === 'user' ? 'User' : 'Kai'}: ${m.content}`).join('\n\n');
        
        // Extract structured data using LLM with JSON schema
        const response = await invokeLLM({
          messages: [
            {
              role: 'system',
              content: `You are an executive assistant for a martial arts dojo. Extract structured data from the conversation. Identify and categorize:

1. **Action Items**: Tasks that need to be completed
2. **Follow-ups**: Items that require follow-up communication or checking
3. **Decisions**: Any decisions that were made during the conversation
4. **Mentioned Students**: Names of any students mentioned (with context)
5. **Mentioned Staff**: Names of any staff/instructors mentioned (with context)
6. **Key Dates/Deadlines**: Any dates or deadlines mentioned
7. **Financial Items**: Any billing, payment, or financial matters discussed

Return the data as a structured JSON object.`
            },
            {
              role: 'user',
              content: `Please extract structured data from this conversation:\n\n${messageHistory}`
            }
          ],
          response_format: {
            type: 'json_schema',
            json_schema: {
              name: 'conversation_extraction',
              strict: true,
              schema: {
                type: 'object',
                properties: {
                  actionItems: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        task: { type: 'string' },
                        priority: { type: 'string', enum: ['high', 'medium', 'low'] },
                        assignee: { type: 'string' }
                      },
                      required: ['task', 'priority', 'assignee'],
                      additionalProperties: false
                    }
                  },
                  followUps: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        item: { type: 'string' },
                        deadline: { type: 'string' }
                      },
                      required: ['item', 'deadline'],
                      additionalProperties: false
                    }
                  },
                  decisions: {
                    type: 'array',
                    items: { type: 'string' }
                  },
                  mentionedStudents: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        name: { type: 'string' },
                        context: { type: 'string' }
                      },
                      required: ['name', 'context'],
                      additionalProperties: false
                    }
                  },
                  mentionedStaff: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        name: { type: 'string' },
                        context: { type: 'string' }
                      },
                      required: ['name', 'context'],
                      additionalProperties: false
                    }
                  },
                  keyDates: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        date: { type: 'string' },
                        description: { type: 'string' }
                      },
                      required: ['date', 'description'],
                      additionalProperties: false
                    }
                  },
                  financialItems: {
                    type: 'array',
                    items: { type: 'string' }
                  }
                },
                required: ['actionItems', 'followUps', 'decisions', 'mentionedStudents', 'mentionedStaff', 'keyDates', 'financialItems'],
                additionalProperties: false
              }
            }
          }
        });
        
        let extractedData;
        try {
          const result = response.choices[0]?.message?.content;
          if (typeof result !== "string") throw new Error("Invalid analysis response");
          extractedData = JSON.parse(result);
        } catch {
          extractedData = {
            actionItems: [],
            followUps: [],
            decisions: [],
            mentionedStudents: [],
            mentionedStaff: [],
            keyDates: [],
            financialItems: []
          };
        }
        
        // Format extracted data as readable message
        let formattedContent = '## 📊 Conversation Extraction\n\n';
        
        if (extractedData.actionItems?.length > 0) {
          formattedContent += '### ✅ Action Items\n';
          extractedData.actionItems.forEach((item: any) => {
            const priorityEmoji = item.priority === 'high' ? '🔴' : item.priority === 'medium' ? '🟡' : '🟢';
            formattedContent += `- ${priorityEmoji} **${item.task}** (Assigned: ${item.assignee})\n`;
          });
          formattedContent += '\n';
        }
        
        if (extractedData.followUps?.length > 0) {
          formattedContent += '### 📞 Follow-ups\n';
          extractedData.followUps.forEach((item: any) => {
            formattedContent += `- ${item.item} (Due: ${item.deadline})\n`;
          });
          formattedContent += '\n';
        }
        
        if (extractedData.decisions?.length > 0) {
          formattedContent += '### 🎯 Decisions\n';
          extractedData.decisions.forEach((item: string) => {
            formattedContent += `- ${item}\n`;
          });
          formattedContent += '\n';
        }
        
        if (extractedData.mentionedStudents?.length > 0) {
          formattedContent += '### 👤 Mentioned Students\n';
          
          // Look up student IDs for each mentioned student
          const { students } = await import("../drizzle/schema");
          const { like, or } = await import("drizzle-orm");
          
          for (const item of extractedData.mentionedStudents) {
            // Try to find the student in the database
            const nameParts = item.name.trim().split(' ');
            const firstName = nameParts[0] || '';
            const lastName = nameParts.slice(1).join(' ') || '';
            
            let studentId = null;
            let studentMatch = null;
            
            if (firstName) {
              const matchingStudents = await db.select()
                .from(students)
                .where(or(
                  like(students.firstName, `%${firstName}%`),
                  like(students.lastName, `%${lastName || firstName}%`)
                ))
                .limit(1);
              
              if (matchingStudents.length > 0) {
                studentMatch = matchingStudents[0];
                studentId = studentMatch.id;
              }
            }
            
            // Add to formatted content with student ID for Save to Card button
            if (studentId) {
              formattedContent += `- **${item.name}** [STUDENT_ID:${studentId}]: ${item.context}\n`;
              // Store the student ID in the extracted data for frontend use
              item.studentId = studentId;
              item.fullName = `${studentMatch?.firstName} ${studentMatch?.lastName}`;
            } else {
              formattedContent += `- **${item.name}**: ${item.context}\n`;
            }
          }
          formattedContent += '\n';
        }
        
        if (extractedData.mentionedStaff?.length > 0) {
          formattedContent += '### 👥 Mentioned Staff\n';
          extractedData.mentionedStaff.forEach((item: any) => {
            formattedContent += `- **${item.name}**: ${item.context}\n`;
          });
          formattedContent += '\n';
        }
        
        if (extractedData.keyDates?.length > 0) {
          formattedContent += '### 📅 Key Dates\n';
          extractedData.keyDates.forEach((item: any) => {
            formattedContent += `- **${item.date}**: ${item.description}\n`;
          });
          formattedContent += '\n';
        }
        
        if (extractedData.financialItems?.length > 0) {
          formattedContent += '### 💰 Financial Items\n';
          extractedData.financialItems.forEach((item: string) => {
            formattedContent += `- ${item}\n`;
          });
          formattedContent += '\n';
        }
        
        // Check if anything was extracted
        const hasContent = Object.values(extractedData).some((arr: any) => arr?.length > 0);
        if (!hasContent) {
          formattedContent += '_No structured data could be extracted from this conversation._\n';
        }
        
        // Save extraction as a Kai message in the conversation
        const [savedMessage] = await db.insert(kaiMessages).values({
          conversationId: input.conversationId,
          role: 'assistant',
          content: formattedContent,
          metadata: JSON.stringify({ 
            type: 'extraction', 
            extractedData,
            generatedAt:new Date().toISOString() 
          })
        });
        
        // Update conversation last message
        await db.update(kaiConversations)
          .set({ 
            preview: 'Conversation data extracted',
            lastMessageAt:new Date().toISOString()
          })
          .where(eq(kaiConversations.id, input.conversationId));
        
        return { 
          success: true, 
          extractedData,
          formattedContent,
          messageId: savedMessage.insertId
        };
      }),

    generateSpeech: orgScopedProcedure
      .input(z.object({
        text: z.string(),
        voiceId: z.string().optional(),
      }))
      .mutation(async ({ input }) => {
        const { generateKaiSpeech } = await import("./_core/elevenlabs");
        const { storagePut } = await import("./storage");
        
        try {
          // Generate speech using ElevenLabs
          const result = await generateKaiSpeech(input.text);
          
          if (!result.success || !result.audioBuffer) {
            return {
              success: false,
              error: result.error || 'Failed to generate speech'
            };
          }
          
          // Upload audio to S3
          const audioKey = `kai-speech/${Date.now()}-${Math.random().toString(36).substring(7)}.mp3`;
          const { url: audioUrl } = await storagePut(audioKey, result.audioBuffer, 'audio/mpeg');
          
          // Calculate audio duration (rough estimate based on text length)
          // Average speaking rate: ~150 words per minute = 2.5 words per second
          const wordCount = input.text.split(/\s+/).length;
          const estimatedDuration = (wordCount / 2.5) * 1000; // in milliseconds
          
          console.log('[Kai TTS] Generated speech:', {
            textLength: input.text.length,
            wordCount,
            estimatedDuration: `${estimatedDuration}ms`,
            audioUrl
          });
          
          return {
            success: true,
            audioUrl,
            audioDuration: estimatedDuration
          };
        } catch (error) {
          console.error('[Kai TTS] Error:', error);
          return {
            success: false,
            error: error instanceof Error ? error.message : 'Unknown error'
          };
        }
      }),

    chat: orgScopedProcedure
      .input(z.object({
        message: z.string().trim().min(1).max(24000),
        avatarName: z.string().optional(),
        conversation_id: z.string().optional(),
        context: z.any().optional(),
        conversationHistory: z.array(z.object({
          role: z.enum(['user', 'assistant', 'system']),
          content: z.string(),
        })).optional(),
        organizationId: z.number().optional(), // For credit consumption
      }).strict())
      .mutation(async ({ input, ctx }) => {
        // Validate input is not undefined
        if (!input) {
          throw new Error('Input is required for kai.chat mutation');
        }
        
        const { message, avatarName = 'Kai', conversationHistory = [] } = input;
        const organizationId = ctx.currentOrganizationId;
        
        
        const brief = async () => {
          const {schoolBrief} = await import("./schoolBrief");
          const {getDashboardStats} = await import("./db");
          return {response:schoolBrief(message,await getDashboardStats(organizationId)),ui_blocks:[]};
        };
        if(!process.env.OPENAI_API_KEY && !process.env.BUILT_IN_FORGE_API_KEY) return brief();
        const { enforceFeatureAccess }=await import("./creditMiddleware");
        await enforceFeatureAccess(organizationId,"CHAT_MESSAGE");
        const {checkSufficientBalance,CREDIT_COSTS,deductCredits}=await import("./creditConsumption");
        const balance=await checkSufficientBalance(organizationId,CREDIT_COSTS.KAI_CHAT);
        if(!balance.sufficient)throw new Error(balance.message||"Insufficient credits.");
        const {chatWithKai}=await import("./services/openai");
        const answer=await chatWithKai(message,conversationHistory,avatarName).catch(()=>null);
        if(!answer)return brief();
        const results=[];
        if(answer.functionCalls?.length){
          for(const call of answer.functionCalls.slice(0,5))results.push(await executeCRMFunction(call.name,call.arguments,ctx));
        }
        const formatted=results.length?formatFunctionResults(results):null;
        const response=formatted?.text||answer.response;
        if(typeof response!=="string"||!response.trim())return brief();
        // Saving a message is not a second billable event.
        const usage=await deductCredits({organizationId,amount:CREDIT_COSTS.KAI_CHAT,taskType:"kai_chat",
          description:"Kai chat",metadata:{messageLength:message.length,responseLength:response.length,hasFunctionCalls:results.length>0}});
        if(!usage.success)throw new Error("Could not record credit usage. Check your credit history.");
        return {response,action_result:results[0],ui_blocks:formatted?.ui_blocks??[]};
      }),

    // Export conversation history
    exportConversations: orgScopedProcedure
      .input(z.object({
        conversationId: z.number().optional(), // If provided, export single conversation; otherwise export all
        format: z.enum(["json", "markdown", "csv"]).default("json"),
      }))
      .query(async ({ input, ctx }) => {
        const { getDb } = await import("./db");
        const { kaiConversations, kaiMessages } = await import("../drizzle/schema");
        const { eq, desc, and, isNull } = await import("drizzle-orm");
        
        const db = await getDb();
        if (!db) throw new Error("Database not available");
        
        // Get conversations
        let conversations;
        if (input.conversationId) {
          // Export single conversation
          conversations = await db.select()
            .from(kaiConversations)
            .where(and(
              eq(kaiConversations.id, input.conversationId),
              eq(kaiConversations.userId, ctx.user.id), eq(kaiConversations.organizationId, ctx.currentOrganizationId),
              isNull(kaiConversations.deletedAt)
            ))
            .limit(1);
        } else {
          // Export all conversations
          conversations = await db.select()
            .from(kaiConversations)
            .where(and(
              eq(kaiConversations.userId, ctx.user.id), eq(kaiConversations.organizationId, ctx.currentOrganizationId),
              isNull(kaiConversations.deletedAt)
            ))
            .orderBy(desc(kaiConversations.lastMessageAt));
        }
        
        if (conversations.length === 0) {
          throw new Error("No conversations found");
        }
        
        // Get messages for each conversation
        const exportData = [];
        for (const conversation of conversations) {
          const messages = await db.select()
            .from(kaiMessages)
            .where(and(eq(kaiMessages.conversationId, conversation.id), isNull(kaiMessages.deletedAt)))
            .orderBy(kaiMessages.createdAt);
          
          exportData.push({
            conversation,
            messages,
          });
        }
        
        // Format based on requested format
        let content: string;
        let filename: string;
        let mimeType: string;
        
        if (input.format === "json") {
          content = JSON.stringify(exportData, null, 2);
          filename = input.conversationId 
            ? `kai-conversation-${input.conversationId}.json`
            : `kai-conversations-${new Date().toISOString().split('T')[0]}.json`;
          mimeType = "application/json";
        } else if (input.format === "markdown") {
          content = exportData.map(({ conversation, messages }) => {
            let md = `# ${conversation.title}\n\n`;
            md += `**Created:** ${new Date(conversation.createdAt).toLocaleString()}\n`;
            md += `**Last Message:** ${new Date(conversation.lastMessageAt).toLocaleString()}\n`;
            md += `**Status:** ${conversation.status}\n`;
            md += `**Category:** ${conversation.category}\n\n`;
            md += `---\n\n`;
            
            messages.forEach(msg => {
              md += `### ${msg.role === 'user' ? '👤 User' : '🤖 Kai'}\n`;
              md += `*${new Date(msg.createdAt).toLocaleString()}*\n\n`;
              md += `${msg.content}\n\n`;
            });
            
            return md;
          }).join('\n\n---\n\n');
          
          filename = input.conversationId
            ? `kai-conversation-${input.conversationId}.md`
            : `kai-conversations-${new Date().toISOString().split('T')[0]}.md`;
          mimeType = "text/markdown";
        } else {
          // Neutralize spreadsheet formula prefixes in both user-controlled fields.
          const csvText = (value: string) => {
            const text = value.replace(/"/g, '""').replace(/[\r\n]/g, ' ');
            return /^\s*[=+@-]/.test(text) ? "'" + text : text;
          };
          content = "Conversation ID,Conversation Title,Message Role,Message Content,Created At\n";
          exportData.forEach(({ conversation, messages }) => {
            messages.forEach(msg => {
              const escapedContent = csvText(msg.content);
              content += `${conversation.id},"${csvText(conversation.title)}",${msg.role},"${escapedContent}",${new Date(msg.createdAt).toISOString()}\n`;
            });
          });
          
          filename = input.conversationId
            ? `kai-conversation-${input.conversationId}.csv`
            : `kai-conversations-${new Date().toISOString().split('T')[0]}.csv`;
          mimeType = "text/csv";
        }
        
        return {
          content,
          filename,
          mimeType,
          count: exportData.length,
        }
      }),

    // Delete all messages from a conversation
    deleteAllMessages: orgScopedProcedure
      .input(z.object({ conversationId: z.number() }))
      .mutation(async ({ input, ctx }) => {
        const { getDb } = await import("./db");
        const { kaiConversations, kaiMessages } = await import("../drizzle/schema");
        const { eq, and, isNull } = await import("drizzle-orm");
        
        const db = await getDb();
        if (!db) throw new Error("Database not available");
        
        // Verify user owns this conversation and it's not deleted
        const [conversation] = await db.select()
          .from(kaiConversations)
          .where(and(
            eq(kaiConversations.id, input.conversationId),
            eq(kaiConversations.userId, ctx.user.id), eq(kaiConversations.organizationId, ctx.currentOrganizationId),
            isNull(kaiConversations.deletedAt)
          ))
          .limit(1);
        
        if (!conversation) {
          throw new Error("Conversation not found or deleted");
        }
        
        // Soft-delete all messages in the conversation (set deletedAt timestamp)
        const now = new Date().toISOString();
        const [result] = await db.update(kaiMessages)
          .set({ deletedAt: now })
          .where(and(
            eq(kaiMessages.conversationId, input.conversationId),
            isNull(kaiMessages.deletedAt)
          ));
        
        // Update conversation to reset preview and last message time
        await db.update(kaiConversations)
          .set({ 
            preview: null,
            lastMessageAt: now
          })
          .where(eq(kaiConversations.id, input.conversationId));
        
        return { success: true, conversationId: input.conversationId, deletedCount: result.affectedRows };
      }),

    // Bulk delete specific messages from a conversation
    bulkDeleteMessages: orgScopedProcedure
      .input(z.object({
        conversationId: z.number(),
        messageIds: z.array(z.number()).min(1).max(100)
      }))
      .mutation(async ({ input, ctx }) => {
        const { getDb } = await import("./db");
        const { kaiConversations, kaiMessages } = await import("../drizzle/schema");
        const { eq, and, isNull, inArray } = await import("drizzle-orm");
        
        const db = await getDb();
        if (!db) throw new Error("Database not available");
        
        // Verify user owns this conversation and it's not deleted
        const [conversation] = await db.select()
          .from(kaiConversations)
          .where(and(
            eq(kaiConversations.id, input.conversationId),
            eq(kaiConversations.userId, ctx.user.id), eq(kaiConversations.organizationId, ctx.currentOrganizationId),
            isNull(kaiConversations.deletedAt)
          ))
          .limit(1);
        
        if (!conversation) {
          throw new Error("Conversation not found or deleted");
        }
        
        // Verify all messages belong to this conversation and are not deleted
        const messagesToDelete = await db.select()
          .from(kaiMessages)
          .where(and(
            eq(kaiMessages.conversationId, input.conversationId),
            inArray(kaiMessages.id, input.messageIds),
            isNull(kaiMessages.deletedAt)
          ));
        
        if (messagesToDelete.length === 0) {
          throw new Error("No messages found to delete");
        }
        
        // Soft-delete the selected messages
        const now = new Date().toISOString();
        await db.update(kaiMessages)
          .set({ deletedAt: now })
          .where(and(
            eq(kaiMessages.conversationId, input.conversationId),
            inArray(kaiMessages.id, input.messageIds),
            isNull(kaiMessages.deletedAt)
          ));
        
        // Get the remaining non-deleted messages to update preview
        const remainingMessages = await db.select()
          .from(kaiMessages)
          .where(and(
            eq(kaiMessages.conversationId, input.conversationId),
            isNull(kaiMessages.deletedAt)
          ))
          .orderBy(kaiMessages.createdAt);
        
        // Update conversation preview with the last remaining message
        const lastMessage = remainingMessages[remainingMessages.length - 1];
        const preview = lastMessage ? lastMessage.content.substring(0, 200) : null;
        
        await db.update(kaiConversations)
          .set({ 
            preview,
            lastMessageAt: lastMessage?.createdAt ?? new Date().toISOString()
          })
          .where(eq(kaiConversations.id, input.conversationId));
        
        return { 
          success: true, 
          conversationId: input.conversationId,
          deletedCount: messagesToDelete.length
        };
      }),

    // Update conversation summary
    updateSummary: orgScopedProcedure
      .input(z.object({
        conversationId: z.number(),
        summary: z.string().max(1200),
      }))
      .mutation(async ({ input, ctx }) => {
        const { getDb } = await import("./db");
        const { kaiConversations } = await import("../drizzle/schema");
        const { eq, and } = await import("drizzle-orm");
        
        const db = await getDb();
        if (!db) throw new Error("Database not available");
        
        // Verify user owns this conversation
        await db.update(kaiConversations)
          .set({
            preview: input.summary,
            updatedAt:new Date().toISOString(),
          })
          .where(and(
            eq(kaiConversations.id, input.conversationId),
            eq(kaiConversations.userId, ctx.user.id), eq(kaiConversations.organizationId, ctx.currentOrganizationId)
          ));
        
        return { success: true };
      }),

    // Generate summary using LLM
    generateSummary: orgScopedProcedure
      .input(z.object({ conversationId: z.number() }))
      .mutation(async ({ input, ctx }) => {
        const { getDb } = await import("./db");
        const { kaiConversations, kaiMessages } = await import("../drizzle/schema");
        const { eq, and } = await import("drizzle-orm");
        const { invokeLLM } = await import("./_core/llm");
        
        const db = await getDb();
        if (!db) throw new Error("Database not available");
        
        const [owned]=await db.select({id:kaiConversations.id}).from(kaiConversations).where(and(
          eq(kaiConversations.id,input.conversationId),eq(kaiConversations.userId,ctx.user.id),eq(kaiConversations.organizationId,ctx.currentOrganizationId)
        )).limit(1);
        if(!owned)throw new Error("Conversation unavailable.");
        const conversationMessages = await db
          .select()
          .from(kaiMessages)
          .where(and(eq(kaiMessages.conversationId, input.conversationId), isNull(kaiMessages.deletedAt)))
          .orderBy(kaiMessages.createdAt);
        
        if (conversationMessages.length === 0) {
          return { summary: "" };
        }
        
        // Format messages for LLM
        const formattedMessages = conversationMessages.map((msg) => ({
          role: msg.role,
          content: msg.content,
        }));
        
        // Generate summary using LLM
        try {
          const response = await invokeLLM({
            messages: [
              {
                role: "system",
                content:
                  "You are a conversation summarizer. Create a concise summary (under 1200 chars) of the conversation including: goals discussed, key decisions made, and pending follow-ups.",
              },
              {
                role: "user",
                content: `Please summarize this conversation:\n\n${formattedMessages
                  .map((m) => `${m.role}: ${m.content}`)
                  .join("\n\n")}`,
              },
            ],
          });
          
          const summary =
            response.choices?.[0]?.message?.content || "Conversation summary";
          const truncatedSummary = String(summary).substring(0, 1200);
          
          // Update conversation with summary
          await db
            .update(kaiConversations)
            .set({
              preview: truncatedSummary,
              updatedAt:new Date().toISOString(),
            })
            .where(eq(kaiConversations.id, input.conversationId));
          
          return { summary: truncatedSummary };
        } catch (error) {
          console.error("Failed to generate summary:", error);
          return { summary: "Unable to generate summary" };
        }
      }),

  // Subscription and credits management
  // School settings: private credentials never belong in a browser response.
  settings: router({
    getSettings: orgScopedProcedure.input(z.object({}).optional()).query(async({ctx})=>{
      const {organizations,schoolProfiles}=await import("../drizzle/schema");
      if(!ctx.db)throw new Error("School records unavailable");
      const [school]=await ctx.db.select({
        id:organizations.id,businessName:organizations.name,timezone:organizations.timezone,
        logoDarkUrl:schoolProfiles.logoDarkUrl,logoLightUrl:schoolProfiles.logoLightUrl,
        primaryColor:organizations.brandColor,
      }).from(organizations).leftJoin(schoolProfiles,eq(schoolProfiles.organizationId,organizations.id)).where(eq(organizations.id,ctx.currentOrganizationId)).limit(1);
      if(!school)throw new Error("Select a school.");
      return {...school,setupCompleted:1};
    }),
    getDojoSettings: protectedProcedure.query(({ctx})=>({setupCompleted:ctx.currentOrganizationId?1:0})),
    getSetupStatus: protectedProcedure.query(({ctx})=>({completed:!!ctx.currentOrganizationId})),
  }),

  // Schedule extractor router for parsing uploaded class schedules
  scheduleExtractor: router({
    // Extract schedule from uploaded file - robust parser with column detection
    extractSchedule: orgScopedProcedure
      .input(z.object({
        fileUrl: z.string().optional(),
        storageKey: z.string().optional(),
        fileType: z.string(),
        fileName: z.string(),
        columnMapping: z.object({
          name: z.number().optional(),
          day: z.number().optional(),
          startTime: z.number().optional(),
          endTime: z.number().optional(),
          instructor: z.number().optional(),
          room: z.number().optional(),
          level: z.number().optional(),
          capacity: z.number().optional(),
        }).optional(),
      }))
      .mutation(async ({ input, ctx }) => {
        const xlsx = await import('xlsx');
        const { storageGetBuffer } = await import('./storage');
        
        // Helper function to normalize column names for matching
        const normalizeHeader = (h: string): string => {
          return h.toLowerCase().replace(/[^a-z0-9]/g, '');
        };
        
        // Column name variations for auto-detection (ordered by specificity - most specific first)
        // Use exact match patterns to avoid false positives (e.g., 'classid' matching 'class')
        const columnPatterns = {
          name: ['classname', 'programname', 'coursename', 'title', 'program', 'course', 'class', 'name'],
          day: ['dayofweek', 'weekday', 'days', 'day', 'schedule'],
          startTime: ['starttime', 'begintime', 'timefrom', 'start', 'begin', 'from'],
          endTime: ['endtime', 'finishtime', 'timeto', 'end', 'finish', 'to'],
          instructor: ['instructor', 'teacher', 'coach', 'staff', 'sensei', 'professor'],
          room: ['room', 'location', 'mat', 'studio', 'area', 'place'],
          level: ['level', 'difficulty', 'skilllevel', 'skill', 'grade', 'agerange'],
          capacity: ['maxcapacity', 'maxstudents', 'capacity', 'max', 'spots', 'size'],
        };
        
        // Columns to exclude from name detection (IDs, codes, etc.)
        const excludeFromName = ['classid', 'id', 'code', 'number', 'agerange'];
        
        // Helper to parse time strings
        const parseTime = (timeStr: string): string | null => {
          if (!timeStr) return null;
          const str = String(timeStr).trim();
          
          // Handle Excel time serial numbers (e.g., 0.6666666666666666 = 4:00 PM)
          if (!isNaN(Number(str)) && Number(str) < 1) {
            const totalMinutes = Math.round(Number(str) * 24 * 60);
            const hours = Math.floor(totalMinutes / 60);
            const minutes = totalMinutes % 60;
            return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}`;
          }
          
          // Try various time formats
          const patterns = [
            /^(\d{1,2}):(\d{2})\s*(am|pm)?$/i,
            /^(\d{1,2})(am|pm)$/i,
            /^(\d{1,2})\s*(am|pm)$/i,
          ];
          
          for (const pattern of patterns) {
            const match = str.match(pattern);
            if (match) {
              let hours = parseInt(match[1]);
              const minutes = match[2] && !isNaN(parseInt(match[2])) ? parseInt(match[2]) : 0;
              const ampm = (match[3] || match[2] || '').toLowerCase();
              
              if (ampm === 'pm' && hours < 12) hours += 12;
              if (ampm === 'am' && hours === 12) hours = 0;
              
              return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}`;
            }
          }
          
          // Try 24-hour format
          const match24 = str.match(/^(\d{1,2}):(\d{2})$/);
          if (match24) {
            return `${match24[1].padStart(2, '0')}:${match24[2]}`;
          }
          
          return null;
        };
        
        // Helper to normalize day names
        const normalizeDay = (dayStr: string): string | null => {
          if (!dayStr) return null;
          const str = String(dayStr).toLowerCase().trim();
          const dayMap: Record<string, string> = {
            'mon': 'Mon', 'monday': 'Mon', 'm': 'Mon',
            'tue': 'Tue', 'tuesday': 'Tue', 'tues': 'Tue', 't': 'Tue',
            'wed': 'Wed', 'wednesday': 'Wed', 'w': 'Wed',
            'thu': 'Thu', 'thursday': 'Thu', 'thurs': 'Thu', 'th': 'Thu',
            'fri': 'Fri', 'friday': 'Fri', 'f': 'Fri',
            'sat': 'Sat', 'saturday': 'Sat', 's': 'Sat',
            'sun': 'Sun', 'sunday': 'Sun', 'su': 'Sun',
          };
          return dayMap[str] || null;
        };
        
        try {
          let arrayBuffer: ArrayBuffer;
          
          // Try to read from storage key first (more reliable), then fall back to URL
          if (input.storageKey) {
            try {
              console.log('[Schedule Extract] Reading from storage key:', input.storageKey);
              arrayBuffer = await storageGetBuffer(input.storageKey);
              console.log('[Schedule Extract] Got buffer, size:', arrayBuffer.byteLength);
            } catch (storageError: any) {
              console.error('[Schedule Extract] Storage read failed, trying URL:', storageError);
              // Fall back to URL if storage key fails
              if (input.fileUrl) {
                const response = await fetch(input.fileUrl);
                if (!response.ok) {
                  return { success: false, classes: [], confidence: 0, error: `Failed to fetch file: ${response.status} ${response.statusText}`, errorType: 'file_access' };
                }
                arrayBuffer = await response.arrayBuffer();
              } else {
                return { success: false, classes: [], confidence: 0, error: `Storage read failed: ${storageError.message}`, errorType: 'file_access' };
              }
            }
          } else if (input.fileUrl) {
            // Fetch from URL
            console.log('[Schedule Extract] Fetching from URL:', input.fileUrl);
            const response = await fetch(input.fileUrl);
            if (!response.ok) {
              return { success: false, classes: [], confidence: 0, error: `Failed to fetch file: ${response.status} ${response.statusText}`, errorType: 'file_access' };
            }
            arrayBuffer = await response.arrayBuffer();
          } else {
            return { success: false, classes: [], confidence: 0, error: 'No file URL or storage key provided', errorType: 'missing_input' };
          }
          
          console.log('[Schedule Extract] Parsing workbook...');
          const workbook = xlsx.read(arrayBuffer, { type: 'array' });
          
          // Get the first sheet
          const sheetName = workbook.SheetNames[0];
          const worksheet = workbook.Sheets[sheetName];
          
          // Convert to JSON with raw values
          const data = xlsx.utils.sheet_to_json(worksheet, { header: 1, raw: false }) as any[][];
          
          console.log('[Schedule Extract] Sheet:', sheetName, 'Rows:', data.length);
          
          if (data.length < 2) {
            return { 
              success: false, 
              classes: [], 
              confidence: 0, 
              error: 'File appears to be empty or has no data rows', 
              rawHeaders: data[0] || [],
              errorType: 'empty_file'
            };
          }
          
          // Extract and normalize headers
          const rawHeaders = (data[0] || []).map(h => String(h || '').trim());
          const normalizedHeaders = rawHeaders.map(normalizeHeader);
          
          console.log('[Schedule Extract] Headers:', rawHeaders);
          
          // DETECT GRID-BASED SCHEDULE FORMAT
          // Grid format: First column = Time, other columns = Days of week with class names in cells
          const isGridFormat = () => {
            if (data.length < 2) return false;
            const firstCol = rawHeaders[0]?.toLowerCase() || '';
            const dayNames = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
            
            // Check if first column looks like time and other columns are day names
            const isTimeColumn = /time|start|hour|slot/i.test(firstCol);
            const otherHeadersAreDays = rawHeaders.slice(1).filter(h => h).every(h => {
              const normalized = h.toLowerCase();
              return dayNames.some(day => normalized.includes(day));
            });
            
            return isTimeColumn && otherHeadersAreDays && rawHeaders.slice(1).filter(h => h).length >= 3;
          };
          
          // If grid format detected, parse it differently
          if (isGridFormat()) {
            console.log('[Schedule Extract] Detected GRID-BASED format');
            
            const classes: any[] = [];
            const dayColumns: Record<number, string> = {};
            
            // Map column indices to day names
            for (let i = 1; i < rawHeaders.length; i++) {
              const dayName = rawHeaders[i]?.toLowerCase() || '';
              const dayMap: Record<string, string> = {
                'monday': 'Monday', 'mon': 'Monday', 'm': 'Monday',
                'tuesday': 'Tuesday', 'tue': 'Tuesday', 'tues': 'Tuesday', 't': 'Tuesday',
                'wednesday': 'Wednesday', 'wed': 'Wednesday', 'w': 'Wednesday',
                'thursday': 'Thursday', 'thu': 'Thursday', 'thurs': 'Thursday', 'th': 'Thursday',
                'friday': 'Friday', 'fri': 'Friday', 'f': 'Friday',
                'saturday': 'Saturday', 'sat': 'Saturday', 's': 'Saturday',
                'sunday': 'Sunday', 'sun': 'Sunday', 'su': 'Sunday',
              };
              
              for (const [key, value] of Object.entries(dayMap)) {
                if (dayName.includes(key)) {
                  dayColumns[i] = value;
                  break;
                }
              }
            }
            
            console.log('[Schedule Extract] Day columns:', dayColumns);
            
            // Parse each time slot row
            for (let i = 1; i < data.length; i++) {
              const row = data[i];
              if (!row || row.every(cell => !cell)) continue;
              
              const timeSlot = String(row[0] || '').trim();
              if (!timeSlot) continue;
              
              const startTime = parseTime(timeSlot);
              if (!startTime) continue;
              
              // For each day column, check if there's a class name
              for (const [colIdx, dayName] of Object.entries(dayColumns)) {
                const className = String(row[parseInt(colIdx)] || '').trim();
                if (className && className.toLowerCase() !== 'none' && className !== '-') {
                  classes.push({
                    name: className,
                    dayOfWeek: dayName,
                    startTime: startTime,
                    endTime: undefined, // Will be set to 1 hour after start time
                    instructor: undefined,
                    location: undefined,
                    level: 'All Levels',
                    maxCapacity: 20,
                  });
                }
              }
            }
            
            // Calculate end times (assume 1 hour duration if not specified)
            const classesWithEndTime = classes.map(cls => {
              if (!cls.endTime && cls.startTime) {
                const [hours, minutes] = cls.startTime.split(':').map(Number);
                const endHours = (hours + 1) % 24;
                cls.endTime = `${endHours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}`;
              }
              return cls;
            });
            
            console.log('[Schedule Extract] Grid format parsed', classesWithEndTime.length, 'classes');
            
            return {
              success: true,
              classes: classesWithEndTime,
              confidence: 1.0,
              formatDetected: 'grid',
              rawHeaders,
            };
          }
          
          // Auto-detect column mapping if not provided (for traditional format)
          let mapping = input.columnMapping || {};
          const detectedMapping: Record<string, number> = {};
          const unmappedRequired: string[] = [];
          
          for (const [field, patterns] of Object.entries(columnPatterns)) {
            // Use provided mapping if available
            if (mapping[field as keyof typeof mapping] !== undefined) {
              detectedMapping[field] = mapping[field as keyof typeof mapping]!;
              continue;
            }
            
            // Try to auto-detect - first try exact match, then partial match
            let idx = -1;
            
            // First pass: exact match
            for (const pattern of patterns) {
              idx = normalizedHeaders.findIndex(h => h === pattern);
              if (idx !== -1) break;
            }
            
            // Second pass: partial match (but exclude ID columns for name field)
            if (idx === -1) {
              for (const pattern of patterns) {
                idx = normalizedHeaders.findIndex((h, i) => {
                  // Skip if already mapped to another field
                  if (Object.values(detectedMapping).includes(i)) return false;
                  // For name field, exclude ID-like columns
                  if (field === 'name' && excludeFromName.some(ex => h.includes(ex))) return false;
                  return h.includes(pattern);
                });
                if (idx !== -1) break;
              }
            }
            
            if (idx !== -1) {
              detectedMapping[field] = idx;
            } else if (['name', 'day', 'startTime', 'endTime'].includes(field)) {
              unmappedRequired.push(field);
            }
          }
          
          console.log('[Schedule Extract] Detected mapping:', detectedMapping);
          console.log('[Schedule Extract] Unmapped required:', unmappedRequired);
          
          // If we can't detect required columns, return with headers for manual mapping
          if (unmappedRequired.length > 0) {
            return {
              success: false,
              classes: [],
              confidence: 0,
              error: `Could not auto-detect columns: ${unmappedRequired.join(', ')}. Please map the columns manually.`,
              errorType: 'mapping_required',
              rawHeaders,
              detectedMapping,
              suggestColumnMapping: true,
              previewRows: data.slice(1, 6).map(row => row.map(cell => String(cell || '')))
            };
          }
          
          // Parse rows into classes
          const classes: any[] = [];
          const warnings: string[] = [];
          const rowErrors: { row: number; error: string }[] = [];
          
          for (let i = 1; i < data.length; i++) {
            const row = data[i];
            if (!row || row.every(cell => !cell)) continue; // Skip empty rows
            
            const getValue = (field: string) => {
              const idx = detectedMapping[field];
              return idx !== undefined && row[idx] !== undefined ? String(row[idx]).trim() : '';
            };
            
            const name = getValue('name');
            const dayRaw = getValue('day');
            const startTimeRaw = getValue('startTime');
            const endTimeRaw = getValue('endTime');
            
            // Validate required fields
            if (!name) {
              rowErrors.push({ row: i + 1, error: 'Missing class name' });
              continue;
            }
            
            // Parse day - handle multiple days separated by comma or slash
            const dayParts = dayRaw.split(/[,\/&]/).map(d => d.trim()).filter(Boolean);
            const days = dayParts.map(normalizeDay).filter(Boolean) as string[];
            
            if (days.length === 0) {
              rowErrors.push({ row: i + 1, error: `Invalid day format: "${dayRaw}"` });
              continue;
            }
            
            // Parse times
            const startTime = parseTime(startTimeRaw);
            const endTime = parseTime(endTimeRaw);
            
            if (!startTime) {
              rowErrors.push({ row: i + 1, error: `Invalid start time: "${startTimeRaw}"` });
              continue;
            }
            
            if (!endTime) {
              rowErrors.push({ row: i + 1, error: `Invalid end time: "${endTimeRaw}"` });
              continue;
            }
            
            // Get optional fields
            const instructor = getValue('instructor') || undefined;
            const room = getValue('room') || undefined;
            const level = getValue('level') || 'All Levels';
            const capacityStr = getValue('capacity');
            const capacity = capacityStr ? parseInt(capacityStr) : undefined;
            
            // Create a single class entry with multiple days instead of separate entries
            // This prevents duplicate class cards for recurring classes
            const classKey = `${name}|${startTime}|${endTime}|${instructor || ''}|${level}|${capacity || 20}`;
            
            // Check if we already have this class with different days
            const existingClass = classes.find(c => 
              c.name === name &&
              c.startTime === startTime &&
              c.endTime === endTime &&
              c.instructor === instructor &&
              c.level === level &&
              c.maxCapacity === (capacity || 20)
            );
            
            if (existingClass) {
              // Add days to existing class entry
              const daysArray = Array.isArray(existingClass.dayOfWeek) 
                ? existingClass.dayOfWeek 
                : [existingClass.dayOfWeek];
              
              for (const day of days) {
                if (!daysArray.includes(day)) {
                  daysArray.push(day);
                }
              }
              
              // Sort days in week order
              const dayOrder = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
              daysArray.sort((a: string, b: string) => dayOrder.indexOf(a) - dayOrder.indexOf(b));
              
              existingClass.dayOfWeek = daysArray;
            } else {
              // Create new class entry with all days
              classes.push({
                name,
                dayOfWeek: days.length === 1 ? days[0] : days,
                startTime,
                endTime,
                instructor,
                location: room,
                level,
                maxCapacity: capacity || 20,
              });
            }
          }
          
          console.log('[Schedule Extract] Parsed', classes.length, 'classes,', rowErrors.length, 'errors');
          
          // Calculate confidence based on success rate
          const totalRows = data.length - 1;
          const successRate = totalRows > 0 ? (totalRows - rowErrors.length) / totalRows : 0;
          const confidence = Math.round(successRate * 100) / 100;
          
          if (classes.length === 0) {
            return {
              success: false,
              classes: [],
              confidence: 0,
              error: rowErrors.length > 0 
                ? `Could not parse any classes. Errors: ${rowErrors.slice(0, 3).map(e => `Row ${e.row}: ${e.error}`).join('; ')}` 
                : 'No valid class data found in the file.',
              errorType: 'parse_error',
              rawHeaders,
              detectedMapping,
              rowErrors: rowErrors.slice(0, 10),
            };
          }
          
          // Add warnings for row errors
          if (rowErrors.length > 0) {
            warnings.push(`${rowErrors.length} row(s) had errors and were skipped`);
          }
          
          // Check for duplicates against existing classes in the database
          const { getDb } = await import('./db');
          const { classes: classesTable } = await import('../drizzle/schema');
          const { eq, and } = await import('drizzle-orm');
          
          const db = await getDb();
          if (db) {
            try {
              // Get organization ID from context
              const organizationId = ctx.currentOrganizationId;
              if (!organizationId) {
                console.warn('[Schedule Extract] No organization ID in context');
                return {
                  success: true,
                  classes,
                  confidence,
                  warnings,
                  rawHeaders,
                  detectedMapping,
                };
              }
              
              // Fetch existing classes for this organization
              const existingClasses = await db.select().from(classesTable).where(eq(classesTable.organizationId, organizationId));
              
              // Mark duplicates in the extracted classes
              for (const extractedClass of classes) {
                const dayOfWeekStr = Array.isArray(extractedClass.dayOfWeek) 
                  ? extractedClass.dayOfWeek.join(',') 
                  : extractedClass.dayOfWeek;
                
                // Check if a class with the same day and time already exists
                const duplicate = existingClasses.find(existing => {
                  const existingDays = existing.dayOfWeek?.split(',') || [];
                  const extractedDays = dayOfWeekStr?.split(',') || [];
                  
                  // Check if any day overlaps
                  const hasOverlappingDay = extractedDays.some((day: string) =>
                    existingDays.includes(day.trim())
                  );
                  
                  // Check if time matches (within 5 minutes tolerance)
                  const timesMatch = existing.startTime === extractedClass.startTime;
                  
                  return hasOverlappingDay && timesMatch;
                });
                
                if (duplicate) {
                  extractedClass.isDuplicate = true;
                  extractedClass.duplicateOf = duplicate.id;
                }
              }
              
              const duplicateCount = classes.filter(c => c.isDuplicate).length;
              if (duplicateCount > 0) {
                warnings.push(`${duplicateCount} class(es) may be duplicates of existing classes`);
              }
            } catch (dbError) {
              console.error('[Schedule Extract] Error checking duplicates:', dbError);
              // Don't fail the entire extraction if duplicate check fails
              warnings.push('Could not check for duplicate classes');
            }
          }
          
          // Create a Kai conversation for approval workflow
          const { kaiConversations, kaiMessages } = await import('../drizzle/schema');
          
          const organizationId = ctx.currentOrganizationId;
          if (!db) throw new Error("School database unavailable.");
          try {
            // Create conversation for schedule approval
            const conversationTitle = `Schedule Import: ${input.fileName}`;
            const [conversationResult] = await db.insert(kaiConversations).values({
              organizationId,
              userId: ctx.user.id,
              title: conversationTitle,
              preview: `${classes.length} classes extracted from ${input.fileName}`,
              category: 'operations',
              priority: 'attention', // This puts it in PENDING column
              status: 'active',
              lastMessageAt: new Date().toISOString(),
            });
            
            const conversationId = Number(conversationResult.insertId);
            
            // Create summary message with schedule details
            const duplicateCount = classes.filter(c => c.isDuplicate).length;
            const nonDuplicateCount = classes.length - duplicateCount;
            
            let summaryText = `📋 **Schedule Import Ready for Approval**\n\n`;
            summaryText += `**File:** ${input.fileName}\n`;
            summaryText += `**Total Classes:** ${classes.length}\n`;
            summaryText += `**New Classes:** ${nonDuplicateCount}\n`;
            if (duplicateCount > 0) {
              summaryText += `**Duplicates:** ${duplicateCount} (will be skipped)\n`;
            }
            summaryText += `\n**Classes to Import:**\n`;
            
            // List first 10 classes
            const classesToShow = classes.filter(c => !c.isDuplicate).slice(0, 10);
            classesToShow.forEach(cls => {
              const days = Array.isArray(cls.dayOfWeek) ? cls.dayOfWeek.join(', ') : cls.dayOfWeek;
              summaryText += `• ${cls.name} - ${days} ${cls.startTime}-${cls.endTime}`;
              if (cls.instructor) summaryText += ` (${cls.instructor})`;
              summaryText += `\n`;
            });
            
            if (nonDuplicateCount > 10) {
              summaryText += `\n... and ${nonDuplicateCount - 10} more\n`;
            }
            
            if (warnings.length > 0) {
              summaryText += `\n⚠️ **Warnings:**\n${warnings.map(w => `• ${w}`).join('\n')}`;
            }
            
            // Store extracted classes in message metadata for later approval
            const metadata = JSON.stringify({
              extractedClasses: classes,
              fileName: input.fileName,
              confidence,
              warnings,
              detectedMapping,
            });
            
            await db.insert(kaiMessages).values({
              conversationId,
              organizationId,
              role: 'assistant',
              content: summaryText,
              metadata,
            });
            
            console.log('[Schedule Extract] Created conversation', conversationId, 'for approval');
            
            return {
              success: true,
              conversationId,
              classes,
              confidence,
              warnings,
              rawHeaders,
              detectedMapping,
              rowErrors: rowErrors.slice(0, 10),
            };
          } catch (convError) {
            console.error('[Schedule Extract] Failed to create conversation:', convError);
            // Fall back to returning classes directly
            return {
              success: true,
              classes,
              confidence,
              warnings,
              rawHeaders,
              detectedMapping,
              rowErrors: rowErrors.slice(0, 10),
            };
          }
        } catch (error: any) {
          console.error('[Schedule Extract] Error:', error);
          
          // Provide specific error messages based on error type
          let errorMessage = 'Failed to extract schedule';
          let errorType = 'unknown';
          
          if (error.message?.includes('fetch') || error.message?.includes('storage')) {
            errorMessage = `Could not read the file: ${error.message}`;
            errorType = 'file_access';
          } else if (error.message?.includes('sheet') || error.message?.includes('workbook') || error.message?.includes('xlsx')) {
            errorMessage = 'Could not parse the spreadsheet. Please ensure it\'s a valid Excel or CSV file.';
            errorType = 'parse_error';
          } else if (error.message) {
            errorMessage = error.message;
          }
          
          return {
            success: false,
            classes: [],
            confidence: 0,
            error: errorMessage,
            errorType,
            rawHeaders: [],
          };
        }
      }),

    // Create classes from extracted schedule
    createClassesFromSchedule: orgScopedProcedure
      .input(z.object({
        classes: z.array(z.object({
          name: z.string(),
          dayOfWeek: z.union([z.string(), z.array(z.string())]),
          startTime: z.string(),
          endTime: z.string(),
          instructor: z.string().optional(),
          location: z.string().optional(),
          level: z.string().optional(),
          maxCapacity: z.number().optional(),
          notes: z.string().optional(),
        }))
      }))
      .mutation(async ({ input, ctx }) => {
        const { getDb } = await import('./db');
        const { classes } = await import('../drizzle/schema');
        const { eq } = await import('drizzle-orm');
        
        const db = await getDb();
        if (!db) {
          return { success: false, createdCount: 0, error: 'Database not available' };
        }
        
        // Get organization ID from context
        const organizationId = ctx.currentOrganizationId;
        if (!organizationId) {
          return { success: false, createdCount: 0, error: 'Organization not found' };
        }
        
        // Helper to format 24h time to 12h display format
        const formatTime = (time24: string): string => {
          const [hours, minutes] = time24.split(':').map(Number);
          const ampm = hours >= 12 ? 'PM' : 'AM';
          const h12 = hours % 12 || 12;
          return `${h12}:${minutes.toString().padStart(2, '0')} ${ampm}`;
        };
        
        let createdCount = 0;
        const errors: string[] = [];
        const createdIds: number[] = [];
        
        try {
          // Store classes with their days (single or multiple)
          for (const cls of input.classes) {
            // Convert dayOfWeek to comma-separated string for storage
            const dayOfWeekStr = Array.isArray(cls.dayOfWeek) 
              ? cls.dayOfWeek.join(',')
              : cls.dayOfWeek;
            try {
              // Format time for display (e.g., "4:00 PM - 5:00 PM")
              const timeDisplay = `${formatTime(cls.startTime)} - ${formatTime(cls.endTime)}`;
              
              console.log('[CreateClasses] Creating:', cls.name, dayOfWeekStr, timeDisplay);
              
              // Only use fields that exist in the schema
              const [result] = await db.insert(classes).values({
                name: cls.name,startTime:cls.startTime,endTime:cls.endTime,level:cls.level??null,room:cls.location??null,
                dayOfWeek: dayOfWeekStr,
                time: timeDisplay,
                instructor: cls.instructor || null,
                capacity: cls.maxCapacity || 20,
                isActive: 1,
                enrolled: 0,
                organizationId: organizationId,
              });
              
              // Get the inserted ID
              if (result.insertId) {
                createdIds.push(Number(result.insertId));
              }
              
              createdCount++;
            } catch (error: any) {
              console.error(`[CreateClasses] Failed to create class ${cls.name}:`, error);
              errors.push(`Failed to create ${cls.name}: ${error.message}`);
            }
          }
        
          console.log('[CreateClasses] Created', createdCount, 'classes, IDs:', createdIds);
        } catch (error: any) {
          console.error('[CreateClasses] Outer error:', error);
          return {
            success: false,
            createdCount: createdCount,
            createdIds: createdIds,
            error: error.message || 'Failed to create classes',
            errors: errors.length > 0 ? errors : undefined
          };
        }
        
        return {
          success: createdCount > 0,
          createdCount,
          createdIds,
          errors: errors.length > 0 ? errors : undefined
        };
      }),
  }),

  // Programs management router
  programs: router({
    access: schoolReader.query(({ ctx }) => ctx.access.canManage),
    // Get all programs
    list: schoolReader.input(z.object({ includeArchived: z.boolean().optional() }).optional()).query(async ({ ctx, input }) => {
      const { getDb } = await import("./db");
      const { programs } = await import("../drizzle/schema");
      const { desc, eq } = await import("drizzle-orm");
      
      const db = await getDb();
      if (!db) throw new Error('Database not available');
      
      // Get organization ID from context for multi-tenancy
      const organizationId = ctx.currentOrganizationId;
      
      // SECURITY: Require organization ID for multi-tenancy - no org = empty list
      if (!organizationId) {
        console.log('[programs.list] No organization ID found, returning empty list for data isolation');
        return [];
      }
      
      const result = await db.select().from(programs)
        .where(and(eq(programs.organizationId, organizationId), input?.includeArchived ? undefined : eq(programs.isActive, 1)))
        .orderBy(desc(programs.createdAt));
      return result;
    }),

    // Get a single program by ID
    getById: schoolReader
      .input(z.object({ id: z.number() }))
      .query(async ({ input, ctx }) => {
        const { getDb } = await import("./db");
        const { programs } = await import("../drizzle/schema");
        const { eq } = await import("drizzle-orm");
        
        const db = await getDb();
        if (!db) throw new Error('Database not available');
        
        const result = await db.select().from(programs).where(and(eq(programs.id, input.id),eq(programs.organizationId,ctx.currentOrganizationId)));
        return result[0] || null;
      }),

    // Create a new program
    create: schoolManager
      .input(z.object({
        name: z.string().trim().min(1).max(255),
        type: z.enum(["membership", "class_pack", "drop_in", "private"]),
        ageRange: z.string().max(100).optional(),
        billing: z.enum(["monthly", "weekly", "per_session", "one_time"]).optional(),
        price: z.number().int().min(0).max(2147483647).nullable().optional(),
        contractLength: z.string().max(50).optional(),
        maxSize: z.number().int().min(1).max(100000).optional(),
        isCoreProgram: z.boolean().optional(),
        showOnKiosk: z.boolean().optional(),
        allowAutopilot: z.boolean().optional(),
        description: z.string().optional(),
      }))
      .mutation(async ({ input, ctx }) => {
        const { getDb } = await import("./db");
        const { programs } = await import("../drizzle/schema");
        
        const db = await getDb();
        if (!db) throw new Error('Database not available');
        
        // SECURITY: Require organization ID for multi-tenancy
        const organizationId = ctx.currentOrganizationId;
        if (!organizationId) {
          throw new Error('Organization ID required for program creation');
        }
        
        const [result] = await db.insert(programs).values({
          organizationId,
          name: input.name,
          type: input.type,
          ageRange: input.ageRange,
          billing: input.billing,
          price: input.price,
          contractLength: input.contractLength,
          maxSize: input.maxSize || 20,
          isCoreProgram: input.isCoreProgram ? 1 : 0,
          showOnKiosk: input.showOnKiosk !== false ? 1 : 0,
          allowAutopilot: input.allowAutopilot ? 1 : 0,
          description: input.description,
          isActive: 1,
        });
        
        return { success: true, id: Number(result.insertId) };
      }),

    // Update an existing program
    update: schoolManager
      .input(z.object({
        id: z.number(),
        name: z.string().trim().min(1).max(255).optional(),
        type: z.enum(["membership", "class_pack", "drop_in", "private"]).optional(),
        ageRange: z.string().max(100).optional(),
        billing: z.enum(["monthly", "weekly", "per_session", "one_time"]).optional(),
        price: z.number().int().min(0).max(2147483647).nullable().optional(),
        contractLength: z.string().max(50).optional(),
        maxSize: z.number().int().min(1).max(100000).optional(),
        isCoreProgram: z.boolean().optional(),
        showOnKiosk: z.boolean().optional(),
        allowAutopilot: z.boolean().optional(),
        description: z.string().optional(),
        isActive: z.boolean().optional(),
      }))
      .mutation(async ({ input, ctx }) => {
        const { getDb } = await import("./db");
        const { programs } = await import("../drizzle/schema");
        const { eq } = await import("drizzle-orm");
        
        const db = await getDb();
        if (!db) throw new Error('Database not available');
        
        const { id, ...updates } = input;
        
        // Convert boolean fields to int
        const dbUpdates: any = { ...updates };
        if (typeof updates.isCoreProgram === 'boolean') dbUpdates.isCoreProgram = updates.isCoreProgram ? 1 : 0;
        if (typeof updates.showOnKiosk === 'boolean') dbUpdates.showOnKiosk = updates.showOnKiosk ? 1 : 0;
        if (typeof updates.allowAutopilot === 'boolean') dbUpdates.allowAutopilot = updates.allowAutopilot ? 1 : 0;
        if (typeof updates.isActive === 'boolean') dbUpdates.isActive = updates.isActive ? 1 : 0;
        
        const target=and(eq(programs.id,id),eq(programs.organizationId,ctx.currentOrganizationId));
        const [owned]=await db.select({id:programs.id}).from(programs).where(target).limit(1);
        if(!owned)throw new TRPCError({code:"NOT_FOUND",message:"Program not found."});
        await db.update(programs).set(dbUpdates).where(target);
        
        return { success: true };
      }),

    // Delete a program
    delete: schoolManager
      .input(z.object({ id: z.number() }))
      .mutation(async ({ input, ctx }) => {
        const { getDb } = await import("./db");
        const { programs } = await import("../drizzle/schema");
        const { eq } = await import("drizzle-orm");
        
        const db = await getDb();
        if (!db) throw new Error('Database not available');
        
        const [changed]=await db.update(programs).set({isActive:0}).where(and(eq(programs.id,input.id),eq(programs.organizationId,ctx.currentOrganizationId)));
        if(!changed.affectedRows)throw new TRPCError({code:"NOT_FOUND",message:"Program not found."});
        
        return { success: true };
      }),
  }),
  
  // The former legacy drafts had no owner or school column. Retain the data,
  // but do not serve legacy draft IDs. The school-linked intake replaces this flow.
  }),
});

export type AppRouter = typeof appRouter;
