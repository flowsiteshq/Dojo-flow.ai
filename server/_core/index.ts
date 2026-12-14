import "dotenv/config";
import express from "express";
import { randomBytes } from "node:crypto";
import { createServer } from "http";
import net from "net";
import session from "express-session";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
// import { registerOAuthRoutes } from "./oauth"; // DISABLED - using custom auth only
import { registerLogoutEndpoint } from "../logoutEndpoint";
import { kioskSettingsRouter } from "../kioskSettingsEndpoint";
import customBackgroundsRouter from "../api.cinematic-backgrounds.js";
import leadCaptureRouter from "../leadCaptureRouter";
import locationConfigRouter from "../locationConfigRouter";
import { handleLeadWebhook } from "../webhookRouter";
import storageProxyRouter from "../storageProxyRouter";
import { appRouter } from "../routers";
import { createContext } from "./context";
import { registerStaffDirectory } from "../staffDirectory";
import { serveStatic, setupVite } from "./vite";
import { startScheduler } from "../services/scheduler";
import passport from "../auth/passport";
import socialAuthRouter from "../auth/socialAuthRouter";
import localAuthRouter from "../auth/localAuthRouter";

function isPortAvailable(port: number): Promise<boolean> {
  return new Promise(resolve => {
    const server = net.createServer();
    server.listen(port, () => {
      server.close(() => resolve(true));
    });
    server.on("error", () => resolve(false));
  });
}

async function findAvailablePort(startPort: number = 3000): Promise<number> {
  for (let port = startPort; port < startPort + 20; port++) {
    if (await isPortAvailable(port)) {
      return port;
    }
  }
  throw new Error(`No available port found starting from ${startPort}`);
}

/**
 * Run one-time startup migrations that can't be handled by drizzle-kit
 * (e.g. column type changes that were missed in migration files)
 */
async function runStartupMigrations() {
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) return;
  try {
    const mysql = await import('mysql2/promise');
    const parsed = new URL(dbUrl);
    const conn = await (mysql as any).createConnection({
      host: parsed.hostname,
      port: parseInt(parsed.port) || 3306,
      user: parsed.username,
      password: parsed.password,
      database: parsed.pathname.replace('/', ''),
      ssl: { rejectUnauthorized: false },
    });

    // Check current column type for photoUrl in users table
    const [cols] = await conn.execute(
      `SHOW COLUMNS FROM \`users\` WHERE Field IN ('photoUrl', 'photoUrlSmall')`
    ) as any;

    for (const col of cols) {
      if (col.Type?.startsWith('varchar')) {
        console.log(`[Migration] Altering users.${col.Field} from ${col.Type} to mediumtext...`);
        await conn.execute(`ALTER TABLE \`users\` MODIFY COLUMN \`${col.Field}\` mediumtext`);
        console.log(`[Migration] \u2713 users.${col.Field} is now mediumtext`);
      } else {
        console.log(`[Migration] users.${col.Field} is already ${col.Type}, no change needed`);
      }
    }

    // Ensure school_profiles table exists
    try {
      await conn.execute(`CREATE TABLE IF NOT EXISTS \`school_profiles\` (
        \`id\` int NOT NULL AUTO_INCREMENT,
        \`organization_id\` int NOT NULL,
        \`school_name\` varchar(255) NOT NULL DEFAULT 'My Dojo',
        \`display_name\` varchar(255) DEFAULT NULL,
        \`tagline\` varchar(500) DEFAULT NULL,
        \`phone\` varchar(50) DEFAULT NULL,
        \`email\` varchar(255) DEFAULT NULL,
        \`website\` varchar(500) DEFAULT NULL,
        \`address_street\` varchar(255) DEFAULT NULL,
        \`address_city\` varchar(100) DEFAULT NULL,
        \`address_state\` varchar(100) DEFAULT NULL,
        \`address_postal\` varchar(20) DEFAULT NULL,
        \`address_country\` varchar(100) DEFAULT NULL,
        \`logo_light_url\` varchar(1000) DEFAULT NULL,
        \`logo_dark_url\` varchar(1000) DEFAULT NULL,
        \`logo_icon_light_url\` varchar(1000) DEFAULT NULL,
        \`logo_icon_dark_url\` varchar(1000) DEFAULT NULL,
        \`brand_color_primary\` varchar(7) DEFAULT NULL,
        \`brand_color_secondary\` varchar(7) DEFAULT NULL,
        \`brand_color_tertiary\` varchar(7) DEFAULT NULL,
        \`timezone\` varchar(100) DEFAULT NULL,
        \`currency\` varchar(10) DEFAULT NULL,
        \`chat_use_full_logo\` tinyint(1) DEFAULT 0,
        \`chat_welcome_message\` text DEFAULT NULL,
        \`created_at\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
        \`updated_at\` timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        PRIMARY KEY (\`id\`),
        UNIQUE KEY \`school_profiles_org_unique\` (\`organization_id\`),
        KEY \`idx_school_profile_org\` (\`organization_id\`)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
      console.log('[Migration] ✓ school_profiles table ensured');
    } catch (e: any) {
      console.warn('[Migration] school_profiles table creation warning:', e.message);
    }

    // Ensure organizations has onboarding_status and onboarding_step columns
    try {
      const [orgCols] = await conn.execute(
        `SHOW COLUMNS FROM \`organizations\` WHERE Field IN ('onboarding_status', 'onboarding_step')`
      ) as any;
      const existingCols = (orgCols as any[]).map((c: any) => c.Field);
      if (!existingCols.includes('onboarding_status')) {
        await conn.execute(`ALTER TABLE \`organizations\` ADD COLUMN \`onboarding_status\` varchar(50) DEFAULT NULL`);
        console.log('[Migration] ✓ Added organizations.onboarding_status column');
      }
      if (!existingCols.includes('onboarding_step')) {
        await conn.execute(`ALTER TABLE \`organizations\` ADD COLUMN \`onboarding_step\` int DEFAULT 1`);
        console.log('[Migration] ✓ Added organizations.onboarding_step column');
      }
    } catch (e: any) {
      console.warn('[Migration] organizations onboarding columns warning:', e.message);
    }

    // Ensure school_profiles has logo_light_data and logo_dark_data columns for inline storage
    try {
      await conn.execute(
        `ALTER TABLE \`school_profiles\` ADD COLUMN IF NOT EXISTS \`logo_light_data\` MEDIUMTEXT NULL`
      );
      await conn.execute(
        `ALTER TABLE \`school_profiles\` ADD COLUMN IF NOT EXISTS \`logo_dark_data\` MEDIUMTEXT NULL`
      );
      console.log('[Migration] ✓ school_profiles logo data columns ensured');
    } catch (logoErr: any) {
      if (!logoErr.message?.includes('Duplicate column') && !logoErr.message?.includes("doesn't exist")) {
        console.warn('[Migration] school_profiles logo columns warning:', logoErr.message);
      }
    }

    await conn.end();
  } catch (err: any) {
    console.warn('[Migration] Startup migration warning (non-fatal):', err.message);
  }
}

async function startServer() {
  const app = express();
  const server = createServer(app);
  // Trust reverse proxy (Manus sandbox proxy, Railway, etc.) so x-forwarded-proto is respected.
  // Without this, req.protocol is always 'http' and cookies never get Secure=true.
  app.set('trust proxy', 1);

  // Run startup migrations (alter column types if needed)
  await runStartupMigrations();
  if (process.env.NODE_ENV === "production") void import("../geminiImageService").then(m => m.checkCreativeModel()).catch(() => console.warn("[KaiCreative] preflight unavailable"));
  try { await (await import('../growthSchema')).ensureGrowthSchema(); }
  catch { console.warn('[Migration] Campaign storage unavailable.'); }
  try { await (await import('../waitQueue')).ensureQueue(); }
  catch { console.warn('[Migration] Class waitlist storage unavailable.'); }
  app.disable("x-powered-by");
  app.use("/api", (_req,res,next) => { res.set("Cache-Control", "private, no-store"); next(); });
  // Stripe webhook (must be before body parser middleware for raw body)
  app.post("/api/webhook/stripe", express.raw({ type: 'application/json' }), async (req, res) => {
    const { handleStripeWebhook } = await import("./stripeWebhook");
    await handleStripeWebhook(req, res);
  });

  // FluidPay webhook
  app.post("/api/webhooks/fluidpay", express.raw({ type: 'application/json' }), async (req, res) => {
    const { handleFluidPayWebhook } = await import("./fluidpayWebhook");
    await handleFluidPayWebhook(req, res);
  });


  // Configure body parser with larger size limit for file uploads
  app.use(express.json({ limit: "50mb" }));
  app.use(express.urlencoded({ limit: "50mb", extended: true }));

  // Session configuration for passport
  app.use(
    session({
      secret: process.env.SESSION_SECRET || process.env.JWT_SECRET || randomBytes(32).toString("hex"),
      resave: false,
      saveUninitialized: false,
      cookie: {
        secure: process.env.NODE_ENV === "production",
        httpOnly: true,
        maxAge: 24 * 60 * 60 * 1000, // 24 hours
      },
    })
  );

  // Initialize Passport
  app.use(passport.initialize());
  app.use(passport.session());

  // Mount local auth routes (email/password login and registration)
  app.use("/api/auth", localAuthRouter);
  // Mount social auth routes (includes /api/auth/google and /api/auth/google/callback)
  app.use("/api/auth", socialAuthRouter);
  // OAuth callback under /api/oauth/callback - DISABLED (using custom auth only)
  // registerOAuthRoutes(app);

  // Logout endpoint under /api/auth/logout
  registerLogoutEndpoint(app);

  // Kiosk settings endpoint (bypasses tRPC)
  app.use(kioskSettingsRouter);

  // Mount custom backgrounds routes
  app.use("/api/custom-backgrounds", customBackgroundsRouter);

  // Mount lead capture routes
  app.use("/api/kai", leadCaptureRouter);

  // Mount location config routes
  app.use("/api/location", locationConfigRouter);

  // Mount storage proxy for serving S3 images (needed because CloudFront URLs don't have public access)
  app.use("/api/storage-proxy", storageProxyRouter);

  // ElevenLabs Text-to-Speech endpoint
  app.post("/api/tts", async (req, res) => {
    const who=await createContext({req,res,info:{} as any});
    if(!who.user||!who.currentOrganizationId||who.organizationRole==="read_only"){res.status(403).json({error:"School access required."});return;}
    try {
      const { text, voiceGender } = req.body;
      
      if (!text) {
        return res.status(400).json({ error: "Text is required" });
      }
      
      // Call ElevenLabs API
      const ELEVENLABS_API_KEY = process.env.ELEVENLABS_API_KEY;
      
      if (!ELEVENLABS_API_KEY) {
        console.error("ELEVENLABS_API_KEY not configured");
        return res.status(500).json({ error: "TTS service not configured" });
      }
      
      // Voice mapping: female = Alexandra, male = Adam (deep, narration)
      const VOICE_ID = voiceGender === 'male' 
        ? "pNInz6obpgDQGcFmaJgB" // Adam - deep male voice for narration
        : "kdmDKE6EkgrWrrykO9Qt"; // Alexandra - Conversational and Real (female)
      
      const response = await fetch(
        `https://api.elevenlabs.io/v1/text-to-speech/${VOICE_ID}`,
        {
          method: "POST",
          headers: {
            "Accept": "audio/mpeg",
            "Content-Type": "application/json",
            "xi-api-key": ELEVENLABS_API_KEY
          },
          body: JSON.stringify({
            text,
            model_id: "eleven_turbo_v2_5",
            voice_settings: {
              stability: 0.98,
              similarity_boost: 0.99,
              style: 0.01,
              use_speaker_boost: true
            }
          })
        }
      );
      
      if (!response.ok) {
        console.error("ElevenLabs API error:", await response.text());
        return res.status(500).json({ error: "TTS generation failed" });
      }
      
      // Stream audio back to client
      const audioBuffer = await response.arrayBuffer();
      res.setHeader("Content-Type", "audio/mpeg");
      res.send(Buffer.from(audioBuffer));
    } catch (error) {
      console.error("TTS endpoint error:", error);
      res.status(500).json({ error: "Internal server error" });
    }
  });

  // REST API endpoint for subscription credits (for backward compatibility)
  app.get("/api/subscription/credits/balance", async (req, res) => {
    try {
      const ctx = await createContext({req,res} as any);
      if (!ctx.user || !ctx.currentOrganizationId) return res.status(401).json({error:"Sign in to a school."});
      const balance = await appRouter.createCaller(ctx).credits.getBalance();
      return res.json({current_balance: balance.creditsRemaining, monthly_allocation: balance.planAllowance,
        usage_this_month: balance.creditsUsed, reset_date: balance.renewalDate});
    } catch { return res.status(503).json({error:"Credit balance unavailable."}); }
  });

  app.post("/api/webhook/leads/create", handleLeadWebhook);

  app.get("/api/webhook/health", (req, res) => {
    res.json({
      status: "ok",
      timestamp: new Date().toISOString(),
      service: "DojoFlow Webhook API",
      version: "9d00f08-tidb-fix",
    });
  });

  registerStaffDirectory(app);

  // Keep legacy clients on the same authorization, tenant boundaries,
  // validation and derived counts as the class workspace.
  const classApi: import("express").RequestHandler = async (req, res) => {
    try {
      const ctx = await createContext({req,res,info: {} as any});
      const caller = appRouter.createCaller(ctx).classes;
      if (req.method === "GET" || req.method === "HEAD") {
        const rows = await caller.getAll();
        res.json(rows.map(c => ({...c, day_of_week:c.dayOfWeek, schedule:c.dayOfWeek,
          type:c.program, start_time:c.startTime, end_time:c.endTime})));
        return;
      }
      const id = Number(req.params.id);
      if (req.method === "DELETE") {
        res.json(await caller.delete({id}));
        return;
      }
      const body = req.body ?? {};
      const data = {...body, program:body.program ?? body.type, dayOfWeek:body.dayOfWeek ?? body.schedule,
        notes:body.notes ?? body.description, startTime:body.startTime ?? body.start_time, endTime:body.endTime ?? body.end_time};
      if (req.method === "POST") res.status(201).json(await caller.create(data));
      else res.json(await caller.update({...data,id}));
    } catch (error) {
      const { getHTTPStatusCodeFromError } = await import("@trpc/server/http");
      const { TRPCError } = await import("@trpc/server");
      const status = error instanceof TRPCError ? getHTTPStatusCodeFromError(error) : 500;
      res.status(status).json({error: status >= 500 ? "Unable to process class request" :
        status === 400 ? "Check class details and try again" : (error as Error).message});
    }
  };
  app.get("/api/classes",classApi);
  app.post("/api/classes",classApi);
  app.put("/api/classes/:id",classApi);
  app.delete("/api/classes/:id",classApi);

  // Students REST API endpoints
  app.use("/api/students", async (req,res,next)=>{
    try {
      const ctx = await createContext({req,res} as any);
      if (!ctx.user || !ctx.currentOrganizationId) return res.status(401).json({error:"Sign in to a school."});
      if (req.method !== "GET" && (ctx.organizationRole==="read_only" || (req.method === "DELETE" && !["owner","admin"].includes(ctx.organizationRole||"")))) return res.status(403).json({error:"Insufficient school permissions."});
      res.locals.schoolId = ctx.currentOrganizationId;
      next();
    } catch { return res.status(503).json({error:"School access unavailable."}); }
  });
  app.get("/api/students", async (req, res) => {
    try {
      const { getDb } = await import("../db");
      const { students } = await import("../../drizzle/schema");
      const { eq } = await import("drizzle-orm");
      const { parse: parseCookieHeader } = await import("cookie");
      
      const db = await getDb();
      if (!db) {
        return res.status(500).json({ error: "Database not available" });
      }
      
      // Get organization ID from session cookie for multi-tenancy
      const organizationId: number = res.locals.schoolId;
      
      // SECURITY: Require organization ID for multi-tenancy - no org = empty list
      if (!organizationId) {
        console.log('[/api/students] No organization ID found, returning empty list for data isolation');
        return res.json([]);
      }
      
      const allStudents = await db.select().from(students).where(eq(students.organizationId, organizationId));
      
      // Transform to snake_case for frontend compatibility
      const transformedStudents = allStudents.map(s => ({
        id: s.id,
        first_name: s.firstName,
        last_name: s.lastName,
        email: s.email || '',
        phone: s.phone || '',
        date_of_birth: s.dateOfBirth,
        age: s.age,
        belt_rank: s.beltRank || 'White',
        status: s.status || 'Active',
        membership_status: s.membershipStatus || 'Standard',
        photo_url: s.photoUrl || '',
        program: s.program || '',
        street_address: s.streetAddress || '',
        city: s.city || '',
        state: s.state || '',
        zip_code: s.zipCode || '',
        latitude: s.latitude || '',
        longitude: s.longitude || '',
        guardian_name: s.guardianName || '',
        guardian_relationship: s.guardianRelationship || '',
        guardian_phone: s.guardianPhone || '',
        guardian_email: s.guardianEmail || '',
        createdAt: s.createdAt,
        updatedAt: s.updatedAt,
      }));
      
      res.json(transformedStudents);
    } catch (error) {
      console.error("Students endpoint error:", error);
      res.status(500).json({ error: "Failed to fetch students" });
    }
  });

  app.get("/api/students/stats", async (req, res) => {
    try {
      const { getDb } = await import("../db");
      const { students } = await import("../../drizzle/schema");
      const { eq, count, and } = await import("drizzle-orm");
      const { parse: parseCookieHeader } = await import("cookie");
      
      const db = await getDb();
      if (!db) {
        return res.status(500).json({ error: "Database not available" });
      }
      
      // Get organization ID from session cookie for multi-tenancy
      const organizationId: number = res.locals.schoolId;
      
      // SECURITY: Require organization ID for multi-tenancy - no org = zero counts
      if (!organizationId) {
        console.log('[/api/students/stats] No organization ID found, returning zeros for data isolation');
        return res.json({
          total_students: 0,
          active_students: 0,
          overdue_payments: 0,
          new_this_month: 0
        });
      }
      
      // Count ALL students for the organization (not just active)
      const totalStudentsResult = await db.select({ count: count() }).from(students).where(eq(students.organizationId, organizationId));
      
      // Count only active students for the organization
      const activeStudentsResult = await db.select({ count: count() }).from(students).where(and(eq(students.organizationId, organizationId), eq(students.status, 'Active')));
      
      res.json({
        total_students: totalStudentsResult[0]?.count || 0,
        active_students: activeStudentsResult[0]?.count || 0,
        overdue_payments: 0,
        new_this_month: 0
      });
    } catch (error) {
      console.error("Students stats endpoint error:", error);
      res.status(500).json({ error: "Failed to fetch stats" });
    }
  });

  app.post("/api/students", async (req, res) => {
    try {
      const { getDb } = await import("../db");
      const { students } = await import("../../drizzle/schema");
      const { parse: parseCookieHeader } = await import("cookie");
      
      const db = await getDb();
      if (!db) {
        return res.status(500).json({ error: "Database not available" });
      }
      
      // Get organization ID from session cookie
      const organizationId: number = res.locals.schoolId;
      
      // Require organization ID for multi-tenancy
      if (!organizationId) {
        return res.status(400).json({ error: "No organization found. Please log in again." });
      }
      
      const { 
        first_name, last_name, name, email, phone, date_of_birth, belt_rank, status, 
        membership_status, street_address, city, state, zip_code, program,
        latitude, longitude, guardian_name, guardian_relationship, guardian_phone, guardian_email
      } = req.body;
      
      // Support both first_name/last_name and name field
      let firstName = first_name;
      let lastName = last_name;
      if (!firstName && name) {
        const nameParts = (name || '').trim().split(/\s+/);
        firstName = nameParts[0] || 'Unknown';
        lastName = nameParts.slice(1).join(' ') || firstName;
      }
      firstName = firstName || 'Unknown';
      lastName = lastName || firstName;
      
      const result = await db.insert(students).values({
        firstName,
        lastName,
        email: email || null,
        phone: phone || null,
        dateOfBirth: date_of_birth || null,
        beltRank: belt_rank || 'White',
        status: status || 'Active',
        membershipStatus: membership_status || 'Standard',
        streetAddress: street_address || null,
        city: city || null,
        state: state || null,
        zipCode: zip_code || null,
        latitude: latitude || null,
        longitude: longitude || null,
        program: program || null,
        guardianName: guardian_name || null,
        guardianRelationship: guardian_relationship || null,
        guardianPhone: guardian_phone || null,
        guardianEmail: guardian_email || null,
        organizationId: organizationId,
      });
      
      res.status(201).json({ success: true, id: result[0].insertId });
    } catch (error) {
      console.error("Create student endpoint error:", error);
      res.status(500).json({ error: "Failed to create student" });
    }
  });

  app.put("/api/students/:id", async (req, res) => {
    try {
      const { getDb } = await import("../db");
      const { students } = await import("../../drizzle/schema");
      const { eq, and } = await import("drizzle-orm");
      const { geocodeAddress } = await import("../geocoding");
      const { parse: parseCookieHeader } = await import("cookie");
      
      const db = await getDb();
      if (!db) {
        return res.status(500).json({ error: "Database not available" });
      }
      
      // Get organization ID from session cookie for multi-tenancy
      const organizationId: number = res.locals.schoolId;
      
      // SECURITY: Require organization ID for multi-tenancy
      if (!organizationId) {
        return res.status(403).json({ error: "No organization found. Please log in again." });
      }
      
      const studentId = parseInt(req.params.id);
      
      // SECURITY: Verify student belongs to user's organization before updating
      const [existingStudent] = await db.select().from(students).where(
        and(eq(students.id, studentId), eq(students.organizationId, organizationId))
      );
      
      if (!existingStudent) {
        return res.status(404).json({ error: "Student not found or access denied" });
      }
      
      const { name, email, phone, date_of_birth, belt_rank, status, membership_status, street_address, city, state, zip_code, program } = req.body;
      
      // Build update data - only include fields that are provided
      const updateData: Record<string, any> = {};
      
      if (name !== undefined) {
        const nameParts = (name || '').trim().split(/\s+/);
        updateData.firstName = nameParts[0] || 'Unknown';
        updateData.lastName = nameParts.slice(1).join(' ') || updateData.firstName;
      }
      if (email !== undefined) updateData.email = email || null;
      if (phone !== undefined) updateData.phone = phone || null;
      if (date_of_birth !== undefined) updateData.dateOfBirth = date_of_birth ? new Date(date_of_birth).toISOString().slice(0,19).replace("T"," ") : null;
      if (belt_rank !== undefined) updateData.beltRank = belt_rank || null;
      if (status !== undefined) updateData.status = status || 'Active';
      if (membership_status !== undefined) updateData.membershipStatus = membership_status || null;
      if (street_address !== undefined) updateData.streetAddress = street_address || null;
      if (city !== undefined) updateData.city = city || null;
      if (state !== undefined) updateData.state = state || null;
      if (zip_code !== undefined) updateData.zipCode = zip_code || null;
      if (program !== undefined) updateData.program = program || null;
      
      // Geocode if address changed
      const hasAddressUpdate = street_address !== undefined || city !== undefined || state !== undefined || zip_code !== undefined;
      if (hasAddressUpdate) {
        const [currentStudent] = await db.select().from(students).where(eq(students.id, studentId));
        if (currentStudent) {
          const addressToGeocode = {
            streetAddress: street_address ?? currentStudent.streetAddress ?? undefined,
            city: city ?? currentStudent.city ?? undefined,
            state: state ?? currentStudent.state ?? undefined,
            zipCode: zip_code ?? currentStudent.zipCode ?? undefined,
          };
          
          if (addressToGeocode.city || addressToGeocode.zipCode) {
            const geocodeResult = await geocodeAddress(addressToGeocode);
            if (geocodeResult) {
              updateData.latitude = geocodeResult.latitude;
              updateData.longitude = geocodeResult.longitude;
            }
          }
        }
      }
      
      await db.update(students).set(updateData).where(and(eq(students.id,studentId),eq(students.organizationId,organizationId)));
      
      res.json({ success: true });
    } catch (error) {
      console.error("Update student endpoint error:", error);
      res.status(500).json({ error: "Failed to update student" });
    }
  });

  app.delete("/api/students/:id", async (req, res) => {
    try {
      const ctx = await createContext({req,res,info:{} as any});
      const result = await appRouter.createCaller(ctx).students.delete({id:Number(req.params.id)});
      res.json(result);
    } catch(error) {
      const { getHTTPStatusCodeFromError } = await import("@trpc/server/http");
      const { TRPCError } = await import("@trpc/server");
      const status = error instanceof TRPCError ? getHTTPStatusCodeFromError(error) : 500;
      res.status(status).json({error:status >= 500 ? "Unable to archive student" : (error as Error).message});
    }
  });

  // tRPC API (must be BEFORE Vite/static setup so it's not caught by catch-all)
  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext,
    })
  );

  // development mode uses Vite, production mode uses static files
  if (process.env.NODE_ENV === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  const preferredPort = parseInt(process.env.PORT || "3000");
  const port = await findAvailablePort(preferredPort);

  if (port !== preferredPort) {
    console.log(`Port ${preferredPort} is busy, using port ${port} instead`);
  }

  server.listen(port, () => {
    console.log(`Server running on http://localhost:${port}/`);
    
    // Start automation scheduler
    startScheduler();
  });
}

startServer().catch(console.error);
