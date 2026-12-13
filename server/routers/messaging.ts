import { z } from 'zod';
import { router } from '../_core/trpc';
import { growthRead, growthWrite } from '../growthAccess';
import { emailTemplates, smsCampaigns } from '../../drizzle/schema';
import { eq, and, desc } from 'drizzle-orm';

// Default email templates that every school gets
const DEFAULT_EMAIL_TEMPLATES = [
  {
    name: 'Welcome New Student',
    subject: 'Welcome to {{school_name}}!',
    category: 'onboarding',
    bodyHtml: `
      <h1>Welcome to {{school_name}}, {{student_name}}!</h1>
      <p>We're excited to have you join our martial arts family.</p>
      <p>Your first class is scheduled for {{first_class_date}}.</p>
      <p>What to bring:</p>
      <ul>
        <li>Comfortable workout clothes</li>
        <li>Water bottle</li>
        <li>Positive attitude!</li>
      </ul>
      <p>See you on the mat!</p>
      <p>{{instructor_name}}</p>
    `,
    bodyText: 'Welcome to {{school_name}}, {{student_name}}! We\'re excited to have you join our martial arts family.',
    variables: JSON.stringify(['school_name', 'student_name', 'first_class_date', 'instructor_name'])
  },
  {
    name: 'Belt Promotion Congratulations',
    subject: 'Congratulations on your {{new_belt}} promotion!',
    category: 'achievements',
    bodyHtml: `
      <h1>Congratulations, {{student_name}}!</h1>
      <p>We're proud to announce your promotion to {{new_belt}}!</p>
      <p>Your dedication and hard work have paid off. This is a significant milestone in your martial arts journey.</p>
      <p>Your next belt ceremony will be on {{ceremony_date}}.</p>
      <p>Keep training hard!</p>
      <p>{{instructor_name}}</p>
    `,
    bodyText: 'Congratulations, {{student_name}}! You\'ve been promoted to {{new_belt}}!',
    variables: JSON.stringify(['student_name', 'new_belt', 'ceremony_date', 'instructor_name'])
  },
  {
    name: 'Class Reminder',
    subject: 'Reminder: {{class_name}} class tomorrow',
    category: 'reminders',
    bodyHtml: `
      <h2>Class Reminder</h2>
      <p>Hi {{student_name}},</p>
      <p>This is a friendly reminder about your upcoming class:</p>
      <ul>
        <li><strong>Class:</strong> {{class_name}}</li>
        <li><strong>Date:</strong> {{class_date}}</li>
        <li><strong>Time:</strong> {{class_time}}</li>
        <li><strong>Location:</strong> {{location}}</li>
      </ul>
      <p>See you there!</p>
    `,
    bodyText: 'Hi {{student_name}}, reminder about your {{class_name}} class on {{class_date}} at {{class_time}}.',
    variables: JSON.stringify(['student_name', 'class_name', 'class_date', 'class_time', 'location'])
  },
  {
    name: 'Payment Due Reminder',
    subject: 'Payment reminder for {{school_name}}',
    category: 'billing',
    bodyHtml: `
      <h2>Payment Reminder</h2>
      <p>Hi {{student_name}},</p>
      <p>This is a friendly reminder that your payment of {{amount}} is due on {{due_date}}.</p>
      <p>You can make a payment online at: {{payment_link}}</p>
      <p>If you've already paid, please disregard this message.</p>
      <p>Thank you!</p>
    `,
    bodyText: 'Hi {{student_name}}, your payment of {{amount}} is due on {{due_date}}. Pay online at {{payment_link}}',
    variables: JSON.stringify(['student_name', 'amount', 'due_date', 'payment_link'])
  }
];

export const messagingRouter = router({
  // Email Templates
  getEmailTemplates: growthRead
    .query(async ({ ctx }) => {
      const db = ctx.growthDb;
      
      const templates = await db
        .select()
        .from(emailTemplates)
        .where(eq(emailTemplates.orgId, ctx.currentOrganizationId))
        .orderBy(emailTemplates.category, emailTemplates.name);
      
      return templates;
    }),

  getEmailTemplate: growthRead
    .input(z.object({ id: z.number() }))
    .query(async ({ ctx, input }) => {
      const db = ctx.growthDb;
      
      const [template] = await db
        .select()
        .from(emailTemplates)
        .where(
          and(
            eq(emailTemplates.id, input.id),
            eq(emailTemplates.orgId, ctx.currentOrganizationId)
          )
        )
        .limit(1);
      
      return template;
    }),

  createEmailTemplate: growthWrite
    .input(z.object({
      name: z.string(),
      subject: z.string(),
      body_html: z.string(),
      body_text: z.string().optional(),
      category: z.string().optional(),
      variables: z.array(z.string()).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = ctx.growthDb;
      
      const [result] = await db
        .insert(emailTemplates)
        .values({
          orgId: ctx.currentOrganizationId,
          name: input.name,
          subject: input.subject,
          bodyHtml: input.body_html,
          bodyText: input.body_text || '',
          category: input.category || 'general',
          variables: JSON.stringify(input.variables || []),
          createdBy: ctx.user.id,
        })
        .$returningId();
      
      return { id: result.id };
    }),

  updateEmailTemplate: growthWrite
    .input(z.object({
      id: z.number(),
      name: z.string(),
      subject: z.string(),
      body_html: z.string(),
      body_text: z.string().optional(),
      category: z.string().optional(),
      variables: z.array(z.string()).optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = ctx.growthDb;
      
      await db
        .update(emailTemplates)
        .set({
          name: input.name,
          subject: input.subject,
          bodyHtml: input.body_html,
          bodyText: input.body_text || '',
          category: input.category || 'general',
          variables: JSON.stringify(input.variables || []),
        })
        .where(
          and(
            eq(emailTemplates.id, input.id),
            eq(emailTemplates.orgId, ctx.currentOrganizationId)
          )
        );
      
      return { success: true };
    }),

  deleteEmailTemplate: growthWrite
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const db = ctx.growthDb;
      
      await db
        .delete(emailTemplates)
        .where(
          and(
            eq(emailTemplates.id, input.id),
            eq(emailTemplates.orgId, ctx.currentOrganizationId),
            eq(emailTemplates.isDefault, 0)
          )
        );
      
      return { success: true };
    }),

  resetToDefaultTemplate: growthWrite
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const db = ctx.growthDb;
      
      // Get the template
      const [template] = await db
        .select()
        .from(emailTemplates)
        .where(
          and(
            eq(emailTemplates.id, input.id),
            eq(emailTemplates.orgId, ctx.currentOrganizationId)
          )
        )
        .limit(1);
      
      if (!template) {
        throw new Error('Template not found');
      }

      // Find matching default template
      const defaultTemplate = DEFAULT_EMAIL_TEMPLATES.find(t => t.name === template.name);
      if (!defaultTemplate) {
        throw new Error('No default template found for this template');
      }

      // Reset to default
      await db
        .update(emailTemplates)
        .set({
          subject: defaultTemplate.subject,
          bodyHtml: defaultTemplate.bodyHtml,
          bodyText: defaultTemplate.bodyText,
          variables: defaultTemplate.variables,
        })
        .where(
          and(
            eq(emailTemplates.id, input.id),
            eq(emailTemplates.orgId, ctx.currentOrganizationId)
          )
        );

      return { success: true };
    }),

  installDefaultTemplates: growthWrite
    .mutation(async ({ ctx }) => {
      const db = ctx.growthDb;
      
      // Check if templates already exist
      const existing = await db
        .select()
        .from(emailTemplates)
        .where(
          and(
            eq(emailTemplates.orgId, ctx.currentOrganizationId),
            eq(emailTemplates.isDefault, 1)
          )
        )
        .limit(1);

      if (existing.length > 0) {
        return { message: 'Default templates already installed', count: 0 };
      }

      // Install default templates
      let installed = 0;
      for (const template of DEFAULT_EMAIL_TEMPLATES) {
        await db
          .insert(emailTemplates)
          .values({
            orgId: ctx.currentOrganizationId,
            name: template.name,
            subject: template.subject,
            bodyHtml: template.bodyHtml,
            bodyText: template.bodyText,
            category: template.category,
            variables: template.variables,
            isDefault: 1,
            createdBy: ctx.user.id,
          });
        installed++;
      }

      return { message: 'Default templates installed', count: installed };
    }),

  // SMS Campaigns
  getSMSCampaigns: growthRead
    .query(async ({ ctx }) => {
      const db = ctx.growthDb;
      
      const campaigns = await db
        .select()
        .from(smsCampaigns)
        .where(eq(smsCampaigns.orgId, ctx.currentOrganizationId))
        .orderBy(desc(smsCampaigns.createdAt));
      
      return campaigns;
    }),

  getSMSCampaign: growthRead
    .input(z.object({ id: z.number() }))
    .query(async ({ ctx, input }) => {
      const db = ctx.growthDb;
      
      const [campaign] = await db
        .select()
        .from(smsCampaigns)
        .where(
          and(
            eq(smsCampaigns.id, input.id),
            eq(smsCampaigns.orgId, ctx.currentOrganizationId)
          )
        )
        .limit(1);
      
      return campaign;
    }),

  createSMSCampaign: growthWrite
    .input(z.object({
      name: z.string(),
      message: z.string().max(160),
      scheduled_at: z.string().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = ctx.growthDb;
      
      const [result] = await db
        .insert(smsCampaigns)
        .values({
          orgId: ctx.currentOrganizationId,
          name: input.name,
          message: input.message,
          status: 'draft',
          scheduledAt: input.scheduled_at || null,
          createdBy: ctx.user.id,
        })
        .$returningId();
      
      return { id: result.id };
    }),

  updateSMSCampaign: growthWrite
    .input(z.object({
      id: z.number(),
      name: z.string(),
      message: z.string().max(160),
      scheduled_at: z.string().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      const db = ctx.growthDb;
      
      await db
        .update(smsCampaigns)
        .set({
          name: input.name,
          message: input.message,
          scheduledAt: input.scheduled_at || null,
        })
        .where(
          and(
            eq(smsCampaigns.id, input.id),
            eq(smsCampaigns.orgId, ctx.currentOrganizationId),
            eq(smsCampaigns.status, 'draft')
          )
        );
      
      return { success: true };
    }),

  sendSMSCampaign: growthWrite
    .input(z.object({id:z.number(),recipient_ids:z.array(z.number())}))
    .mutation(async () => {
      throw new Error("Bulk SMS delivery is not enabled. Your draft has not been sent.");
    }),

  deleteSMSCampaign: growthWrite
    .input(z.object({ id: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const db = ctx.growthDb;
      
      await db
        .delete(smsCampaigns)
        .where(
          and(
            eq(smsCampaigns.id, input.id),
            eq(smsCampaigns.orgId, ctx.currentOrganizationId),
            eq(smsCampaigns.status, 'draft')
          )
        );
      
      return { success: true };
    }),
});
