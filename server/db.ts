import mysql from "mysql2/promise";
import { eq, desc, and, or, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import { users, staffPins, studentMessages, studentMessageAttachments, students } from "../drizzle/schema";
type InsertUser = typeof users.$inferInsert;
type InsertStaffPin = typeof staffPins.$inferInsert;
type InsertStudentMessage = typeof studentMessages.$inferInsert;
import { ENV } from './_core/env';
import * as schema from "../drizzle/schema";
import { DEFAULT_KIOSK_CONFIG } from '../shared/kioskConfig';

// Fallback function for missing schema export
function getDefaultKioskSettings() {
  return DEFAULT_KIOSK_CONFIG;
}

// Type alias for compatibility
type KioskSettings = typeof DEFAULT_KIOSK_CONFIG;

let _db: ReturnType<typeof drizzle<typeof schema, mysql.Pool>> | null = null;
let _pool: mysql.Pool | null = null;

// TiDB Serverless (and some Railway MySQL versions) reject parameterized LIMIT
// ("Incorrect arguments to LIMIT"). Proxying execute() -> query() on both the
// pool AND each connection forces the text protocol, which sends LIMIT as a
// literal number rather than a prepared-statement placeholder.
function createTiDBCompatiblePool(url: string): mysql.Pool {
  const pool = mysql.createPool({
    uri: url,
    ssl: { rejectUnauthorized: false },
  }) as any;

  // Patch pool-level execute -> query
  pool.execute = pool.query.bind(pool);

  // Patch every connection obtained from the pool so Drizzle's
  // per-connection execute() calls are also routed through query()
  const origGetConnection = pool.getConnection.bind(pool);
  pool.getConnection = async function () {
    const conn = await origGetConnection();
    (conn as any).execute = (conn as any).query.bind(conn);
    return conn;
  };

  return pool as mysql.Pool;
}

// Lazily create the drizzle instance so local tooling can run without a DB.
export async function getDb() {
  if (!_db && process.env.DATABASE_URL) {
    try {
      if (!_pool) {
        _pool = createTiDBCompatiblePool(process.env.DATABASE_URL);
      }
      // mode: 'default' is required for mysql2 driver
      _db = drizzle(_pool, { schema, mode: 'default' });
    } catch (error) {
      console.warn("[Database] Failed to connect:", error);
      _db = null;
      _pool = null;
    }
  }
  return _db;
}
export async function upsertUser(user: InsertUser): Promise<void> {
  if (!user.openId) {
    throw new Error("User openId is required for upsert");
  }

  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot upsert user: database not available");
    return;
  }

  try {
    const values: InsertUser = {
      openId: user.openId,
    };
    const updateSet: Record<string, unknown> = {};

    const textFields = ["name", "email", "loginMethod"] as const;
    type TextField = (typeof textFields)[number];

    const assignNullable = (field: TextField) => {
      const value = user[field];
      if (value === undefined) return;
      const normalized = value ?? null;
      values[field] = normalized;
      updateSet[field] = normalized;
    };

    textFields.forEach(assignNullable);

    if (user.lastSignedIn !== undefined) {
      values.lastSignedIn = user.lastSignedIn;
      updateSet.lastSignedIn = user.lastSignedIn;
    }
    if (user.role !== undefined) {
      values.role = user.role;
      updateSet.role = user.role;
    } else if (user.openId === ENV.ownerOpenId) {
      values.role = 'admin';
      updateSet.role = 'admin';
    }

    if (!values.lastSignedIn) {
      values.lastSignedIn = new Date().toISOString();
    }

    if (Object.keys(updateSet).length === 0) {
      updateSet.lastSignedIn = new Date().toISOString();
    }

    await db.insert(users).values(values).onDuplicateKeyUpdate({
      set: updateSet,
    });
  } catch (error) {
    console.error("[Database] Failed to upsert user:", error);
    throw error;
  }
}

export async function getUserByOpenId(openId: string) {
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot get user: database not available");
    return undefined;
  }

  const result = await db.select().from(users).where(eq(users.openId, openId)).limit(1);

  return result.length > 0 ? result[0] : undefined;
}

/**
 * Get all active staff PINs
 */
export async function getActiveStaffPins() {
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot get staff PINs: database not available");
    return [];
  }

  const result = await db.select().from(staffPins).where(eq(staffPins.isActive, 1));
  return result;
}

/**
 * Get staff PIN by ID
 */
export async function getStaffPinById(id: number) {
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot get staff PIN: database not available");
    return undefined;
  }

  const result = await db.select().from(staffPins).where(eq(staffPins.id, id)).limit(1);
  return result.length > 0 ? result[0] : undefined;
}

/**
 * Update last used timestamp for a staff PIN
 */
export async function updateStaffPinLastUsed(id: number) {
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot update staff PIN: database not available");
    return;
  }

  await db.update(staffPins)
    .set({  lastUsed:new Date().toISOString()  })
    .where(eq(staffPins.id, id));
}

/**
 * Create a new staff PIN
 */
export async function createStaffPin(pin: InsertStaffPin) {
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot create staff PIN: database not available");
    return;
  }

  await db.insert(staffPins).values(pin);
}

/**
 * Get all staff PINs (active and inactive)
 */
export async function getAllStaffPins() {
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot get staff PINs: database not available");
    return [];
  }

  const result = await db.select().from(staffPins);
  return result;
}

/**
 * Update a staff PIN
 */
export async function updateStaffPin(id: number, updates: Partial<InsertStaffPin>) {
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot update staff PIN: database not available");
    return;
  }

  await db.update(staffPins)
    .set(updates)
    .where(eq(staffPins.id, id));
}

/**
 * Toggle staff PIN active status
 */
export async function toggleStaffPinActive(id: number, isActive: number) {
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot toggle staff PIN: database not available");
    return;
  }

  await db.update(staffPins)
    .set({ isActive })
    .where(eq(staffPins.id, id));
}

/**
 * Delete a staff PIN
 */
export async function deleteStaffPin(id: number) {
  const db = await getDb();
  if (!db) {
    console.warn("[Database] Cannot delete staff PIN: database not available");
    return;
  }

  await db.delete(staffPins).where(eq(staffPins.id, id));
}


/**
 * CRM Dashboard Helper Functions
 */

// Get dashboard statistics
import { getDashboardAlerts } from "./alertsHelper";

export async function getDashboardStats(organizationId?: number | null) {
  const db=await getDb();
  if(!organizationId||!db)throw new Error("Select an available school.");
  const {students,leads,classes,classSessions,organizations,studentAttendance,studentTuition}=await import("../drizzle/schema");
  const {eq,count,and,gte,lt,ne,or,isNull,sum}=await import("drizzle-orm");
  const {schoolDate,scheduledOccurrences}=await import("./kaiOverview");
  const [school]=await db.select({tz:organizations.timezone}).from(organizations).where(eq(organizations.id,organizationId));
  const today=schoolDate(new Date(),school.tz);
  const plus=(n:number)=>new Date(Date.parse(today+"T12:00:00Z")+n*86400000).toISOString().slice(0,10);
  const month=today.slice(0,7)+"-01",next=new Date(Date.UTC(Number(today.slice(0,4)),Number(today.slice(5,7)),1)).toISOString().slice(0,10);
  const roster=eq(students.organizationId,organizationId),pipeline=and(eq(leads.organizationId,organizationId),or(isNull(leads.source),ne(leads.source,"Fictitious - Lead Orbit Test")));
  const [members,prospects,courses,sessions,[attendance],[paid],alerts]=await Promise.all([
    db.select({status:students.status,createdAt:students.createdAt}).from(students).where(roster),
    db.select({stage:leads.stage,createdAt:leads.createdAt}).from(leads).where(pipeline),
    db.select().from(classes).where(and(eq(classes.organizationId,organizationId),eq(classes.isActive,1))).orderBy(classes.startTime),
    db.select({classId:classSessions.classId,sessionDate:classSessions.sessionDate,status:classSessions.status}).from(classSessions)
      .innerJoin(classes,eq(classes.id,classSessions.classId)).where(and(eq(classes.organizationId,organizationId),gte(classSessions.sessionDate,today),lt(classSessions.sessionDate,plus(1)))),
    db.select({n:count()}).from(studentAttendance).innerJoin(students,eq(students.id,studentAttendance.studentId))
      .where(and(roster,eq(studentAttendance.status,"attended"),gte(studentAttendance.classDate,today),lt(studentAttendance.classDate,plus(1)))),
    db.select({total:sum(studentTuition.amount)}).from(studentTuition).innerJoin(students,eq(students.id,studentTuition.studentId))
      .where(and(roster,eq(studentTuition.status,"paid"),gte(studentTuition.paidDate,month),lt(studentTuition.paidDate,next))),
    getDashboardAlerts(organizationId),
  ]);
  const since=plus(-6);
  return {total_students:members.length,active_students:members.filter(m=>m.status==="Active").length,
    new_enrollments:members.filter(m=>m.createdAt>=since&&m.status==="Active").length,
    total_leads:prospects.length,new_leads:prospects.filter(p=>p.createdAt.slice(0,10)===today).length,
    trials_scheduled:prospects.filter(p=>p.stage==="trial_scheduled").length,todays_attendance:attendance.n,
    monthly_revenue:Number(paid.total??0)/100,alerts,
    todays_classes:scheduledOccurrences(courses,sessions,today).todayClasses.map(c=>({name:c.name,time:c.startTime||c.time,enrolled:c.enrolled}))};
}

// Search students by name, phone, or email
export async function searchStudents(query: string, organizationId?: number | null) {
  const db = await getDb();
  if (!db) {
    return [];
  }
  
  // If no organization is provided, return empty results (no fake data for new accounts)
  if (!organizationId) {
    return [];
  }
  
  const { students } = await import("../drizzle/schema");
  const { or, like, sql, and, eq } = await import("drizzle-orm");
  
  const searchPattern = `%${query}%`;
  
  // Search conditions
  const searchConditions = or(
    like(students.firstName, searchPattern),
    like(students.lastName, searchPattern),
    like(students.email, searchPattern),
    like(students.phone, searchPattern),
    // Also search concatenated full name (handles "marcus johnson" queries)
    sql`CONCAT(${students.firstName}, ' ', ${students.lastName}) LIKE ${searchPattern}`
  );
  
  // Apply organization filter for multi-tenancy
  const whereCondition = and(eq(students.organizationId, organizationId), searchConditions);
  
  const results = await db.select().from(students).where(whereCondition).limit(10);
  
  if (results.length > 0) {
  }
  
  return results;
}


/**
 * Student Portal Helper Functions
 */

// Get student by email for login
export async function getStudentByEmail(email: string) {
  const db = await getDb();
  if (!db) return null;
  
  const { students, studentAccounts, beltProgress } = await import("../drizzle/schema");
  const { eq } = await import("drizzle-orm");
  
  // First try to find by student account email
  const accountResult = await db.select().from(studentAccounts).where(eq(studentAccounts.email, email)).limit(1);
  
  if (accountResult.length > 0) {
    const account = accountResult[0];
    // Get the student data
    const studentResult = await db.select().from(students).where(eq(students.id, account.studentId)).limit(1);
    if (studentResult.length > 0) {
      // Get belt progress
      const progressResult = await db.select().from(beltProgress).where(eq(beltProgress.studentId, account.studentId)).limit(1);
      return {
        account,
        student: studentResult[0],
        beltProgress: progressResult[0] || null
      };
    }
  }
  
  // Fallback: try to find by student email directly
  const studentResult = await db.select().from(students).where(eq(students.email, email)).limit(1);
  if (studentResult.length > 0) {
    const student = studentResult[0];
    const progressResult = await db.select().from(beltProgress).where(eq(beltProgress.studentId, student.id)).limit(1);
    return {
      account: null,
      student,
      beltProgress: progressResult[0] || null
    };
  }
  
  return null;
}

// Portal attendance comes from student_attendance via the authenticated member
// router. Kiosk visits alone never count as classes toward a promotion.
// Create student portal account
export async function createStudentAccount(studentId: number, email: string, passwordHash: string) {
  const db = await getDb();
  if (!db) return null;
  
  const { studentAccounts } = await import("../drizzle/schema");
  
  await db.insert(studentAccounts).values({
    studentId,
    email,
    passwordHash,
    isActive: 1
  });
  
  return { success: true };
}

// Verify student login
export async function verifyStudentLogin(email: string, password: string) {
  const db = await getDb();
  if (!db) return null;
  
  const { studentAccounts, students, beltProgress } = await import("../drizzle/schema");
  const { eq } = await import("drizzle-orm");
  const bcrypt = await import("bcryptjs");
  
  // Find account by email
  const accountResult = await db.select().from(studentAccounts).where(eq(studentAccounts.email, email)).limit(1);
  
  if (accountResult.length === 0) {
    return { success: false, error: 'Account not found' };
  }
  
  const account = accountResult[0];
  
  if (!account.isActive) {
    return { success: false, error: 'Account is inactive' };
  }
  
  // Verify password
  const isValid = await bcrypt.compare(password, account.passwordHash);
  if (!isValid) {
    return { success: false, error: 'Invalid password' };
  }
  
  // Get student data
  const studentResult = await db.select().from(students).where(eq(students.id, account.studentId)).limit(1);
  if (studentResult.length === 0) {
    return { success: false, error: 'Student not found' };
  }
  
  // Get belt progress
  const progressResult = await db.select().from(beltProgress).where(eq(beltProgress.studentId, account.studentId)).limit(1);
  
  // Update last login
  await db.update(studentAccounts)
    .set({  lastLoginAt:new Date().toISOString()  })
    .where(eq(studentAccounts.id, account.id));
  
  return {
    success: true,
    student: studentResult[0],
    beltProgress: progressResult[0] || null
  };
}


// ============================================
// Belt Test Functions
// ============================================

function mysqlUtc(value: Date) {
  return value.toISOString().slice(0, 19).replace("T", " ");
}

// Get upcoming belt tests for a student's next belt level
export async function getUpcomingBeltTests(nextBelt: string) {
  const db = await getDb();
  if (!db) return [];
  
  const { beltTests } = await import("../drizzle/schema");
  const { eq, and, gte } = await import("drizzle-orm");
  
  const now = new Date();
  
  const tests = await db.select()
    .from(beltTests)
    .where(and(
      eq(beltTests.beltLevel, nextBelt),
      eq(beltTests.status, 'open'),
      gte(beltTests.testDate, mysqlUtc(now))
    ))
    .orderBy(beltTests.testDate);
  
  return tests;
}

// Get all upcoming belt tests (for admin view)
export async function getAllUpcomingBeltTests() {
  const db = await getDb();
  if (!db) return [];
  
  const { beltTests } = await import("../drizzle/schema");
  const { gte, desc } = await import("drizzle-orm");
  
  const now = new Date();
  
  const tests = await db.select()
    .from(beltTests)
    .where(gte(beltTests.testDate, mysqlUtc(now)))
    .orderBy(beltTests.testDate);
  
  return tests;
}

// Get a single belt test by ID
export async function getBeltTestById(testId: number) {
  const db = await getDb();
  if (!db) return null;
  
  const { beltTests } = await import("../drizzle/schema");
  const { eq } = await import("drizzle-orm");
  
  const result = await db.select().from(beltTests).where(eq(beltTests.id, testId)).limit(1);
  return result[0] || null;
}

// Create a new belt test
export async function createBeltTest(data: {
  name: string;
  beltLevel: string;
  testDate: Date;
  startTime: string;
  endTime?: string;
  location: string;
  maxCapacity?: number;
  instructorId?: number;
  instructorName?: string;
  fee?: number;
  notes?: string;
  minAttendanceRequired?: number;
  minClassesRequired?: number;
}) {
  const db = await getDb();
  if (!db) return null;
  
  const { beltTests } = await import("../drizzle/schema");
  
  const result = await db.insert(beltTests).values({
    name: data.name,
    beltLevel: data.beltLevel,
    testDate: mysqlUtc(data.testDate),
    startTime: data.startTime,
    endTime: data.endTime,
    location: data.location,
    maxCapacity: data.maxCapacity || 20,
    instructorId: data.instructorId,
    instructorName: data.instructorName,
    fee: data.fee || 0,
    notes: data.notes,
    minAttendanceRequired: data.minAttendanceRequired || 80,
    minClassesRequired: data.minClassesRequired || 20,
    status: 'open'
  });
  
  return { id: result[0].insertId };
}

// Check if student is eligible for belt test registration
export async function checkBeltTestEligibility(studentId: number, testId: number) {
  const db = await getDb();
  if (!db) return { eligible: false, reason: 'Database error' };
  
  const { beltTests, beltProgress, beltTestRegistrations, students } = await import("../drizzle/schema");
  const { eq, and } = await import("drizzle-orm");
  
  // Get student info
  const studentResult = await db.select().from(students).where(eq(students.id, studentId)).limit(1);
  if (studentResult.length === 0) {
    return { eligible: false, reason: 'Student not found' };
  }
  const student = studentResult[0];
  
  // Get belt test info
  const testResult = await db.select().from(beltTests).where(eq(beltTests.id, testId)).limit(1);
  if (testResult.length === 0) {
    return { eligible: false, reason: 'Belt test not found' };
  }
  const test = testResult[0];
  
  // Check if test is still open
  if (test.status !== 'open') {
    return { eligible: false, reason: 'This belt test is no longer accepting registrations' };
  }
  
  // Check capacity
  if (test.currentRegistrations >= test.maxCapacity) {
    return { eligible: false, reason: 'This belt test is full' };
  }
  
  // Check if already registered
  const existingReg = await db.select()
    .from(beltTestRegistrations)
    .where(and(
      eq(beltTestRegistrations.testId, testId),
      eq(beltTestRegistrations.studentId, studentId),
      eq(beltTestRegistrations.status, 'registered')
    ))
    .limit(1);
  
  if (existingReg.length > 0) {
    return { eligible: false, reason: 'You are already registered for this test' };
  }
  
  // Get belt progress
  const progressResult = await db.select().from(beltProgress).where(eq(beltProgress.studentId, studentId)).limit(1);
  if (progressResult.length === 0) {
    return { eligible: false, reason: 'Belt progress not found. Please contact the front desk.' };
  }
  const progress = progressResult[0];
  
  // Check if testing for correct belt level
  if (progress.nextBelt !== test.beltLevel) {
    return { 
      eligible: false, 
      reason: `This test is for ${test.beltLevel} Belt. Your next belt is ${progress.nextBelt}.` 
    };
  }
  
  // Check attendance requirement
  if (progress.qualifiedAttendance < (test.minAttendanceRequired ?? 80)) {
    return { 
      eligible: false, 
      reason: `Minimum ${test.minAttendanceRequired ?? 80}% attendance required. Your current attendance: ${progress.qualifiedAttendance}%`
    };
  }
  
  // Check class requirement
  if (progress.qualifiedClasses < (test.minClassesRequired ?? 20)) {
    return { 
      eligible: false, 
      reason: `Minimum ${test.minClassesRequired ?? 20} qualified classes required. Your current classes: ${progress.qualifiedClasses}`
    };
  }
  
  return { 
    eligible: true, 
    student,
    test,
    progress
  };
}

// Register student for belt test
export async function registerForBeltTest(studentId: number, testId: number) {
  const db = await getDb();
  if (!db) return { success: false, error: 'Database error' };
  
  const { beltTests, beltTestRegistrations, beltProgress, students } = await import("../drizzle/schema");
  const { eq } = await import("drizzle-orm");
  
  // Check eligibility first
  const eligibility = await checkBeltTestEligibility(studentId, testId);
  if (!eligibility.eligible) {
    return { success: false, error: eligibility.reason };
  }
  
  // Get student and progress data
  const studentResult = await db.select().from(students).where(eq(students.id, studentId)).limit(1);
  const progressResult = await db.select().from(beltProgress).where(eq(beltProgress.studentId, studentId)).limit(1);
  
  const student = studentResult[0];
  const progress = progressResult[0];
  
  // Create registration
  const result = await db.insert(beltTestRegistrations).values({
    testId,
    studentId,
    studentName: `${student.firstName} ${student.lastName}`,
    currentBelt: progress.currentBelt,
    attendanceAtRegistration: progress.qualifiedAttendance,
    classesAtRegistration: progress.qualifiedClasses,
    status: 'registered',
    paymentStatus: 'pending'
  });
  
  // Update test registration count
  await db.update(beltTests)
    .set({  
      currentRegistrations: eligibility.test!.currentRegistrations + 1,
      updatedAt:new Date().toISOString()
     })
    .where(eq(beltTests.id, testId));
  
  return { 
    success: true, 
    registrationId: result[0].insertId 
  };
}

// Cancel belt test registration
export async function cancelBeltTestRegistration(studentId: number, testId: number) {
  const db = await getDb();
  if (!db) return { success: false, error: 'Database error' };
  
  const { beltTests, beltTestRegistrations } = await import("../drizzle/schema");
  const { eq, and } = await import("drizzle-orm");
  
  // Find the registration
  const regResult = await db.select()
    .from(beltTestRegistrations)
    .where(and(
      eq(beltTestRegistrations.testId, testId),
      eq(beltTestRegistrations.studentId, studentId),
      eq(beltTestRegistrations.status, 'registered')
    ))
    .limit(1);
  
  if (regResult.length === 0) {
    return { success: false, error: 'Registration not found' };
  }
  
  // Update registration status
  await db.update(beltTestRegistrations)
    .set({  
      status: 'cancelled',
      updatedAt:new Date().toISOString()
     })
    .where(eq(beltTestRegistrations.id, regResult[0].id));
  
  // Get test to update count
  const testResult = await db.select().from(beltTests).where(eq(beltTests.id, testId)).limit(1);
  if (testResult.length > 0) {
    await db.update(beltTests)
      .set({  
        currentRegistrations: Math.max(0, testResult[0].currentRegistrations - 1),
        updatedAt:new Date().toISOString()
       })
      .where(eq(beltTests.id, testId));
  }
  
  return { success: true };
}

// Get student's belt test registrations
export async function getStudentBeltTestRegistrations(studentId: number) {
  const db = await getDb();
  if (!db) return [];
  
  const { beltTestRegistrations, beltTests } = await import("../drizzle/schema");
  const { eq, desc } = await import("drizzle-orm");
  
  const registrations = await db.select({
    registration: beltTestRegistrations,
    test: beltTests
  })
    .from(beltTestRegistrations)
    .leftJoin(beltTests, eq(beltTestRegistrations.testId, beltTests.id))
    .where(eq(beltTestRegistrations.studentId, studentId))
    .orderBy(desc(beltTestRegistrations.registeredAt));
  
  return registrations;
}

// Get registrations for a specific belt test (admin view)
export async function getBeltTestRegistrations(testId: number) {
  const db = await getDb();
  if (!db) return [];
  
  const { beltTestRegistrations, students } = await import("../drizzle/schema");
  const { eq } = await import("drizzle-orm");
  
  const registrations = await db.select({
    registration: beltTestRegistrations,
    student: students
  })
    .from(beltTestRegistrations)
    .leftJoin(students, eq(beltTestRegistrations.studentId, students.id))
    .where(eq(beltTestRegistrations.testId, testId));
  
  return registrations;
}


// ==================== Student Portal Messaging ====================

/**
 * Get all messages for a student (inbox)
 */
export async function getStudentMessages(studentId: number) {
  const db = await getDb();
  if (!db) return [];

  try {
    const result = await db
      .select()
      .from(studentMessages)
      .where(eq(studentMessages.studentId, studentId))
      .orderBy(desc(studentMessages.createdAt));
    
    return result;
  } catch (error) {
    console.error("Error fetching student messages:", error);
    return [];
  }
}

/**
 * Get a single message by ID
 */
export async function getStudentMessageById(messageId: number, studentId: number) {
  const db = await getDb();
  if (!db) return null;

  try {
    const result = await db
      .select()
      .from(studentMessages)
      .where(and(
        eq(studentMessages.id, messageId),
        eq(studentMessages.studentId, studentId)
      ))
      .limit(1);
    
    return result[0] || null;
  } catch (error) {
    console.error("Error fetching student message:", error);
    return null;
  }
}

/**
 * Get message thread (message and its replies)
 */
export async function getMessageThread(messageId: number, studentId: number) {
  const db = await getDb();
  if (!db) return [];

  try {
    // Get the original message and all replies
    const result = await db
      .select()
      .from(studentMessages)
      .where(and(
        eq(studentMessages.studentId, studentId),
        or(
          eq(studentMessages.id, messageId),
          eq(studentMessages.parentMessageId, messageId)
        )
      ))
      .orderBy(studentMessages.createdAt);
    
    return result;
  } catch (error) {
    console.error("Error fetching message thread:", error);
    return [];
  }
}

/**
 * Send a new message (from student)
 */
export async function sendStudentMessage(data: {
  studentId: number;
  subject?: string;
  content: string;
  parentMessageId?: number;
}) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  try {
    // Get student name
    const student = await db
      .select({ firstName: students.firstName, lastName: students.lastName })
      .from(students)
      .where(eq(students.id, data.studentId))
      .limit(1);
    
    const studentName = student[0] 
      ? `${student[0].firstName} ${student[0].lastName}`
      : "Student";

    const result = await db.insert(studentMessages).values({
      studentId: data.studentId,
      senderType: "student",
      senderId: data.studentId,
      senderName: studentName,
      subject: data.subject || null,
      content: data.content,
      parentMessageId: data.parentMessageId || null,
      isRead: 0,
      priority: "normal",
    });

    return { success: true, messageId: result[0].insertId };
  } catch (error) {
    console.error("Error sending student message:", error);
    throw error;
  }
}

/**
 * Send a message from staff to student
 */
export async function sendStaffMessageToStudent(data: {
  studentId: number;
  staffId: number;
  staffName: string;
  subject?: string;
  content: string;
  parentMessageId?: number;
  priority?: "normal" | "high" | "urgent";
}) {
  const db = await getDb();
  if (!db) throw new Error("Database not available");

  try {
    const result = await db.insert(studentMessages).values({
      studentId: data.studentId,
      senderType: "staff",
      senderId: data.staffId,
      senderName: data.staffName,
      subject: data.subject || null,
      content: data.content,
      parentMessageId: data.parentMessageId || null,
      isRead: 0,
      priority: data.priority || "normal",
    });

    return { success: true, messageId: result[0].insertId };
  } catch (error) {
    console.error("Error sending staff message:", error);
    throw error;
  }
}

/**
 * Mark a message as read
 */
export async function markMessageAsRead(messageId: number, studentId: number) {
  const db = await getDb();
  if (!db) return false;

  try {
    await db
      .update(studentMessages)
      .set({  
        isRead: 1,
        readAt:new Date().toISOString()
       })
      .where(and(
        eq(studentMessages.id, messageId),
        eq(studentMessages.studentId, studentId)
      ));
    
    return true;
  } catch (error) {
    console.error("Error marking message as read:", error);
    return false;
  }
}

/**
 * Get unread message count for a student
 */
export async function getUnreadMessageCount(studentId: number) {
  const db = await getDb();
  if (!db) return 0;

  try {
    const result = await db
      .select({ count: sql<number>`COUNT(*)` })
      .from(studentMessages)
      .where(and(
        eq(studentMessages.studentId, studentId),
        eq(studentMessages.isRead, 0),
        eq(studentMessages.senderType, "staff") // Only count staff messages as unread
      ));
    
    return result[0]?.count || 0;
  } catch (error) {
    console.error("Error getting unread count:", error);
    return 0;
  }
}

/**
 * Get all students for staff messaging interface
 */
export async function getStudentsForMessaging() {
  const db = await getDb();
  if (!db) return [];

  try {
    const result = await db
      .select({
        id: students.id,
        firstName: students.firstName,
        lastName: students.lastName,
        email: students.email,
        phone: students.phone,
        beltRank: students.beltRank,
        status: students.status,
        photoUrl: students.photoUrl,
      })
      .from(students)
      .where(eq(students.status, "Active"))
      .orderBy(students.lastName, students.firstName);
    
    return result;
  } catch (error) {
    console.error("Error fetching students for messaging:", error);
    return [];
  }
}

/**
 * Get message history between staff and a specific student
 */
export async function getStaffStudentMessageHistory(studentId: number) {
  const db = await getDb();
  if (!db) return [];

  try {
    const result = await db
      .select()
      .from(studentMessages)
      .where(eq(studentMessages.studentId, studentId))
      .orderBy(desc(studentMessages.createdAt))
      .limit(100);
    
    return result;
  } catch (error) {
    console.error("Error fetching message history:", error);
    return [];
  }
}

/**
 * Delete a message (soft delete or hard delete based on requirements)
 */
export async function deleteStudentMessage(messageId: number, studentId: number) {
  const db = await getDb();
  if (!db) return false;

  try {
    // Only allow deleting messages sent by the student
    await db
      .delete(studentMessages)
      .where(and(
        eq(studentMessages.id, messageId),
        eq(studentMessages.studentId, studentId),
        eq(studentMessages.senderType, "student")
      ));
    
    return true;
  } catch (error) {
    console.error("Error deleting message:", error);
    return false;
  }
}


// ============================================
// STUDENT PASSWORD RESET HELPERS
// ============================================

import { studentPasswordResetTokens, studentPasswords } from "../drizzle/schema";
import crypto from "crypto";

/**
 * Generate a secure random token for password reset
 */
export function generateResetToken(): string {
  return crypto.randomBytes(32).toString("hex");
}

/**
 * Hash a password using SHA256 (for demo - use bcrypt in production)
 */
export function hashPassword(password: string): string {
  return crypto.createHash("sha256").update(password).digest("hex");
}

/**
 * Verify a password against a hash
 */
export function verifyPasswordHash(password: string, hash: string): boolean {
  return hashPassword(password) === hash;
}

/**
 * Create a password reset token for a student
 */
export async function createPasswordResetToken(studentId: number): Promise<{ token: string; expiresAt: Date } | null> {
  const db = await getDb();
  if (!db) return null;
  
  const token = generateResetToken();
  const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour from now
  
  try {
    // Invalidate any existing tokens for this student
    await db.update(studentPasswordResetTokens)
      .set({ used: 1 })
      .where(eq(studentPasswordResetTokens.studentId, studentId));
    
    // Create new token
    await db.insert(studentPasswordResetTokens).values({
      studentId,
      token,
      expiresAt: mysqlUtc(expiresAt),
      used: 0,
    });
    
    return { token, expiresAt };
  } catch (error) {
    console.error("Error creating reset token:", error);
    return null;
  }
}

/**
 * Validate a password reset token
 */
export async function validateResetToken(token: string): Promise<{ valid: boolean; studentId?: number; error?: string }> {
  const db = await getDb();
  if (!db) return { valid: false, error: "Database not available" };
  
  try {
    const [tokenRecord] = await db.select()
      .from(studentPasswordResetTokens)
      .where(eq(studentPasswordResetTokens.token, token))
      .limit(1);
    
    if (!tokenRecord) {
      return { valid: false, error: "Invalid or expired reset link" };
    }
    
    if (tokenRecord.used) {
      return { valid: false, error: "This reset link has already been used" };
    }
    
    const expiry = Date.parse(tokenRecord.expiresAt.replace(" ", "T").replace(/Z?$/, "Z"));
    if (!Number.isFinite(expiry) || Date.now() >= expiry) {
      return { valid: false, error: "This reset link has expired" };
    }
    
    return { valid: true, studentId: tokenRecord.studentId };
  } catch (error) {
    console.error("Error validating token:", error);
    return { valid: false, error: "Failed to validate token" };
  }
}

/**
 * Reset a student's password using a valid token
 */
export async function resetStudentPassword(token: string, newPassword: string): Promise<{ success: boolean; error?: string }> {
  const db = await getDb();
  if (!db) return { success: false, error: "Database not available" };
  
  // Validate the token first
  const validation = await validateResetToken(token);
  if (!validation.valid || !validation.studentId) {
    return { success: false, error: validation.error };
  }
  
  const passwordHash = hashPassword(newPassword);
  
  try {
    // Check if student already has a password record
    const [existingPassword] = await db.select()
      .from(studentPasswords)
      .where(eq(studentPasswords.studentId, validation.studentId))
      .limit(1);
    
    if (existingPassword) {
      // Update existing password
      await db.update(studentPasswords)
        .set({  passwordHash, lastChangedAt:new Date().toISOString()  })
        .where(eq(studentPasswords.studentId, validation.studentId));
    } else {
      // Create new password record
      await db.insert(studentPasswords).values({
        studentId: validation.studentId,
        passwordHash,
      });
    }
    
    // Mark token as used
    await db.update(studentPasswordResetTokens)
      .set({  used: 1, usedAt:new Date().toISOString()  })
      .where(eq(studentPasswordResetTokens.token, token));
    
    return { success: true };
  } catch (error) {
    console.error("Error resetting password:", error);
    return { success: false, error: "Failed to reset password" };
  }
}

/**
 * Get student by ID for password reset
 */
export async function getStudentById(studentId: number) {
  const db = await getDb();
  if (!db) return null;
  
  try {
    const [student] = await db.select()
      .from(students)
      .where(eq(students.id, studentId))
      .limit(1);
    
    return student || null;
  } catch (error) {
    console.error("Error getting student:", error);
    return null;
  }
}


/**
 * KIOSK DESIGNER DATABASE HELPERS
 */

/**
 * Get all kiosk devices for an organization
 */
// COMMENTED OUT: getKioskDevices
// export async function getKioskDevices(organizationId: number) {
//   const db = await getDb();
//   if (!db) return [];
//   
//   try {
//     const devices = await db.select()
//       .from(schema.kiosks) // TODO: kioskDevices
//       .where(eq(schema.kioskDevices.organizationId, organizationId));
//     
//     return devices;
//   } catch (error) {
//     console.error("Error getting kiosk devices:", error);
//     return [];
//   }
// }

/**
 * Get a single kiosk device by ID
 */
// COMMENTED OUT: getKioskDeviceById
// export async function getKioskDeviceById(deviceId: number) {
//   const db = await getDb();
//   if (!db) return null;
//   
//   try {
//     const [device] = await db.select()
//       .from(schema.kiosks) // TODO: kioskDevices
//       .where(eq(schema.kioskDevices.id, deviceId))
//       .limit(1);
//     
//     return device || null;
//   } catch (error) {
//     console.error("Error getting kiosk device:", error);
//     return null;
//   }
// }

/**
 * Create a new kiosk device
 */
// COMMENTED OUT: createKioskDevice
// export async function createKioskDevice(data: schema.InsertKioskDevice) {
//   const db = await getDb();
//   if (!db) return null;
//   
//   try {
//     const result = await db.insert(schema.kioskDevices).values(data);
//     const deviceId = (result as any).insertId;
//     return await getKioskDeviceById(deviceId);
//   } catch (error) {
//     console.error("Error creating kiosk device:", error);
//     return null;
//   }
// }

/**
 * Update kiosk device status
 */
// COMMENTED OUT: updateKioskDeviceStatus
// export async function updateKioskDeviceStatus(deviceId: number, status: string, onlineStatus: number = 0) {
//   const db = await getDb();
//   if (!db) return false;
//   
//   try {
//     await db.update(schema.kioskDevices)
//       .set({  
//         status: status as any,
//         onlineStatus,
//         lastSyncAt:new Date().toISOString(),
//         updatedAt:new Date().toISOString(),
//        })
//       .where(eq(schema.kioskDevices.id, deviceId));
//     
//     return true;
//   } catch (error) {
//     console.error("Error updating kiosk device status:", error);
//     return false;
//   }
// }

/**
 * Get all kiosk themes for an organization
 */
// COMMENTED OUT: getKioskThemes
// export async function getKioskThemes(organizationId: number) {
//   const db = await getDb();
//   if (!db) return [];
//   
//   try {
//     const themes = await db.select()
//       .from(schema.kioskLocations) // TODO: kioskThemes
//       .where(eq(schema.kioskThemes.organizationId, organizationId))
//       .orderBy(desc(schema.kioskThemes.isDefault), desc(schema.kioskThemes.updatedAt));
//     
//     return themes;
//   } catch (error) {
//     console.error("Error getting kiosk themes:", error);
//     return [];
//   }
// }

/**
 * Get a single kiosk theme by ID with its assets
 */
// COMMENTED OUT: getKioskThemeById
// export async function getKioskThemeById(themeId: number) {
//   const db = await getDb();
//   if (!db) return null;
//   
//   try {
//     const [theme] = await db.select()
//       .from(schema.kioskLocations) // TODO: kioskThemes
//       .where(eq(schema.kioskThemes.id, themeId))
//       .limit(1);
//     
//     if (!theme) return null;
//     
//     const assets = await db.select()
//       .from(schema.kioskThemeAssets)
//       .where(eq(schema.kioskThemeAssets.themeId, themeId));
//     
//     return { ...theme, assets };
//   } catch (error) {
//     console.error("Error getting kiosk theme:", error);
//     return null;
//   }
// }

/**
 * Create a new kiosk theme
 */
// COMMENTED OUT: createKioskTheme
// export async function createKioskTheme(data: schema.InsertKioskTheme) {
//   const db = await getDb();
//   if (!db) return null;
//   
//   try {
//     const result = await db.insert(schema.kioskThemes).values(data);
//     const themeId = (result as any).insertId;
//     return await getKioskThemeById(themeId);
//   } catch (error) {
//     console.error("Error creating kiosk theme:", error);
//     return null;
//   }
// }

/**
 * Update kiosk theme
 */
// COMMENTED OUT: updateKioskTheme
// export async function updateKioskTheme(themeId: number, data: Partial<schema.InsertKioskTheme>) {
//   const db = await getDb();
//   if (!db) return false;
//   
//   try {
//     await db.update(schema.kioskThemes)
//       .set({  ...data, updatedAt:new Date().toISOString()  })
//       .where(eq(schema.kioskThemes.id, themeId));
//     
//     return true;
//   } catch (error) {
//     console.error("Error updating kiosk theme:", error);
//     return false;
//   }
// }

/**
 * Delete a kiosk theme
 */
// COMMENTED OUT: deleteKioskTheme
// export async function deleteKioskTheme(themeId: number) {
//   const db = await getDb();
//   if (!db) return false;
//   
//   try {
//     // Delete assets first
//     await db.delete(schema.kioskThemeAssets)
//       .where(eq(schema.kioskThemeAssets.themeId, themeId));
//     
//     // Delete theme
//     await db.delete(schema.kioskThemes)
//       .where(eq(schema.kioskThemes.id, themeId));
//     
//     return true;
//   } catch (error) {
//     console.error("Error deleting kiosk theme:", error);
//     return false;
//   }
// }

/**
 * Set a theme as active (only one active per org)
 */
// COMMENTED OUT: setActiveKioskTheme
// export async function setActiveKioskTheme(organizationId: number, themeId: number) {
//   const db = await getDb();
//   if (!db) return false;
//   
//   try {
//     // Deactivate all themes for this org
//     await db.update(schema.kioskThemes)
//       .set({ isActive: 0 })
//       .where(eq(schema.kioskThemes.organizationId, organizationId));
//     
//     // Activate the selected theme
//     await db.update(schema.kioskThemes)
//       .set({  isActive: 1, updatedAt:new Date().toISOString()  })
//       .where(eq(schema.kioskThemes.id, themeId));
//     
//     return true;
//   } catch (error) {
//     console.error("Error setting active kiosk theme:", error);
//     return false;
//   }
// }

/**
 * Add or update theme assets
 */
// COMMENTED OUT: upsertKioskThemeAsset
// export async function upsertKioskThemeAsset(data: schema.InsertKioskThemeAsset) {
//   const db = await getDb();
//   if (!db) return null;
//   
//   try {
//     // Check if asset already exists
//     const [existing] = await db.select()
//       .from(schema.kioskThemeAssets)
//       .where(
//         eq(schema.kioskThemeAssets.themeId, data.themeId!) &&
//         eq(schema.kioskThemeAssets.assetType, data.assetType!)
//       )
//       .limit(1);
//     
//     if (existing) {
//       // Update existing asset
//       await db.update(schema.kioskThemeAssets)
//         .set({  ...data, updatedAt:new Date().toISOString()  })
//         .where(eq(schema.kioskThemeAssets.id, existing.id));
//       
//       return existing.id;
//     } else {
//       // Create new asset
//       const result = await db.insert(schema.kioskThemeAssets).values(data);
//       return (result as any).insertId;
//     }
//   } catch (error) {
//     console.error("Error upserting kiosk theme asset:", error);
//     return null;
//   }
// }

/**
 * Get active theme for a device
 */
// COMMENTED OUT: getActiveThemeForDevice
// export async function getActiveThemeForDevice(deviceId: number) {
//   const db = await getDb();
//   if (!db) return null;
//   
//   try {
//     const [assignment] = await db.select()
//       .from(schema.kioskAssignments)
//       .where(eq(schema.kioskAssignments.deviceId, deviceId))
//       .orderBy(desc(schema.kioskAssignments.assignedAt))
//       .limit(1);
//     
//     if (!assignment) return null;
//     
//     return await getKioskThemeById(assignment.themeId);
//   } catch (error) {
//     console.error("Error getting active theme for device:", error);
//     return null;
//   }
// }

/**
 * Create a kiosk deployment
 */
// COMMENTED OUT: createKioskDeployment
// export async function createKioskDeployment(data: schema.InsertKioskDeployment) {
//   const db = await getDb();
//   if (!db) return null;
//   
//   try {
//     const result = await db.insert(schema.kioskDeployments).values(data);
//     const deploymentId = (result as any).insertId;
//     
//     const [deployment] = await db.select()
//       .from(schema.kioskDeployments)
//       .where(eq(schema.kioskDeployments.id, deploymentId))
//       .limit(1);
//     
//     return deployment || null;
//   } catch (error) {
//     console.error("Error creating kiosk deployment:", error);
//     return null;
//   }
// }

/**
 * Get recent deployments for a device
 */
// COMMENTED OUT: getDeviceDeployments
// export async function getDeviceDeployments(deviceId: number, limit: number = 10) {
//   const db = await getDb();
//   if (!db) return [];
//   
//   try {
//     const deployments = await db.select()
//       .from(schema.kioskDeployments)
//       .where(eq(schema.kioskDeployments.deviceId, deviceId))
//       .orderBy(desc(schema.kioskDeployments.createdAt))
//       .limit(limit);
//     
//     return deployments;
//   } catch (error) {
//     console.error("Error getting device deployments:", error);
//     return [];
//   }
// }

/**
 * Create a kiosk schedule
 */
// COMMENTED OUT: createKioskSchedule
// export async function createKioskSchedule(data: schema.InsertKioskSchedule) {
//   const db = await getDb();
//   if (!db) return null;
//   
//   try {
//     const result = await db.insert(schema.kioskSchedules).values(data);
//     const scheduleId = (result as any).insertId;
//     
//     const [schedule] = await db.select()
//       .from(schema.kioskSchedules)
//       .where(eq(schema.kioskSchedules.id, scheduleId))
//       .limit(1);
//     
//     return schedule || null;
//   } catch (error) {
//     console.error("Error creating kiosk schedule:", error);
//     return null;
//   }
// }

/**
 * Get schedules for a theme
 */
// COMMENTED OUT: getThemeSchedules
// export async function getThemeSchedules(themeId: number) {
//   const db = await getDb();
//   if (!db) return [];
//   
//   try {
//     const schedules = await db.select()
//       .from(schema.kioskSchedules)
//       .where(eq(schema.kioskSchedules.themeId, themeId))
//       .orderBy(desc(schema.kioskSchedules.startDate));
//     
//     return schedules;
//   } catch (error) {
//     console.error("Error getting theme schedules:", error);
//     return [];
//   }
// }

/**
 * Update kiosk schedule
 */
// COMMENTED OUT: updateKioskSchedule
// export async function updateKioskSchedule(scheduleId: number, data: Partial<schema.InsertKioskSchedule>) {
//   const db = await getDb();
//   if (!db) return false;
//   
//   try {
//     await db.update(schema.kioskSchedules)
//       .set({  ...data, updatedAt:new Date().toISOString()  })
//       .where(eq(schema.kioskSchedules.id, scheduleId));
//     
//     return true;
//   } catch (error) {
//     console.error("Error updating kiosk schedule:", error);
//     return false;
//   }
// }

/**
 * Delete kiosk schedule
 */
// COMMENTED OUT: deleteKioskSchedule
// export async function deleteKioskSchedule(scheduleId: number) {
//   const db = await getDb();
//   if (!db) return false;
//   
//   try {
//     await db.delete(schema.kioskSchedules)
//       .where(eq(schema.kioskSchedules.id, scheduleId));
//     
//     return true;
//   } catch (error) {
//     console.error("Error deleting kiosk schedule:", error);
//     return false;
//   }
// }


/**
 * Kiosk Settings Helpers
 */
import { z as kioskZ } from "zod";

// Legacy location JSON and newer device designs share this column. Parse the
// fields used by these helpers without stripping unrecognized design settings.
const locationBackground = kioskZ.looseObject({
  type: kioskZ.enum(["image", "color", "custom", "solid", "preset"]).optional(),
  imageUrl: kioskZ.string().nullish(),
  customUrl: kioskZ.string().nullish(),
  presetKey: kioskZ.string().nullish(),
  color: kioskZ.string().optional(),
  blur: kioskZ.number().optional(),
  dim: kioskZ.number().optional(),
  vignette: kioskZ.boolean().optional(),
});
const locationSettings = kioskZ.looseObject({
  theme: kioskZ.union([kioskZ.string(), kioskZ.looseObject({
    mode: kioskZ.string().optional(),
    primaryColor: kioskZ.string().optional(),
    accentColor: kioskZ.string().optional(),
    fontFamily: kioskZ.string().optional(),
  })]).optional(),
  appearance: kioskZ.looseObject({ backgroundImageUrl: kioskZ.string().nullish() }).optional(),
  background: locationBackground.optional(),
});
type LocationSettings = kioskZ.infer<typeof locationSettings>;
type LocationBackground = kioskZ.infer<typeof locationBackground>;

function readLocationSettings(value: unknown): LocationSettings | undefined {
  try {
    // Some older MySQL rows contain a JSON string inside serialized JSON.
    for (let pass = 0; pass < 2 && typeof value === "string"; pass++) {
      value = JSON.parse(value);
    }
    return locationSettings.safeParse(value).data;
  } catch {
    return undefined;
  }
}

function locationSettingsWithDefaults(value: unknown) {
  return { ...getDefaultKioskSettings(), ...readLocationSettings(value) };
}

export async function getKioskSettingsByLocationSlug(kioskSlug: string): Promise<ReturnType<typeof locationSettingsWithDefaults>> {
  const db = await getDb();
  if (!db) return getDefaultKioskSettings();
  try {
    const result = await db.select().from(schema.locations).where(eq(schema.locations.kioskSlug, kioskSlug)).limit(1);
    if (result.length === 0) return getDefaultKioskSettings();
    return locationSettingsWithDefaults(result[0].kioskSettings);
  } catch (error) {
    console.error("[Database] Failed to get kiosk settings:", error);
    return getDefaultKioskSettings();
  }
}

export async function getKioskSettingsByLocationId(locationId: number): Promise<ReturnType<typeof locationSettingsWithDefaults>> {
  const db = await getDb();
  if (!db) return getDefaultKioskSettings();
  try {
    const result = await db.select().from(schema.locations).where(eq(schema.locations.id, locationId)).limit(1);
    if (result.length === 0) return getDefaultKioskSettings();
    return locationSettingsWithDefaults(result[0].kioskSettings);
  } catch (error) {
    console.error("[Database] Failed to get kiosk settings:", error);
    return getDefaultKioskSettings();
  }
}

export async function updateKioskSettings(locationId: number, settings: LocationSettings): Promise<boolean> {
  const db = await getDb();
  if (!db) return false;
  try {
    const currentSettings = await getKioskSettingsByLocationId(locationId);
    const mergedSettings: LocationSettings = {
      ...currentSettings,
      theme: typeof settings.theme === "string" ? settings.theme : settings.theme
        ? { ...(typeof currentSettings.theme === "object" ? currentSettings.theme : {}), ...settings.theme }
        : currentSettings.theme,
      background: settings.background ? { ...currentSettings.background, ...settings.background } : currentSettings.background,
      appearance: settings.appearance ? { ...currentSettings.appearance, ...settings.appearance } : currentSettings.appearance,
    };
    await db.update(schema.locations).set({  kioskSettings: JSON.stringify(mergedSettings), updatedAt:new Date().toISOString()  }).where(eq(schema.locations.id, locationId));
    return true;
  } catch (error) {
    console.error("[Database] Failed to update kiosk settings:", error);
    return false;
  }
}

export async function updateKioskBackgroundImage(locationId: number, imageUrl: string, blur: number = 0, dim: number = 0): Promise<boolean> {
  const db = await getDb();
  if (!db) {
    console.error('[DEBUG] updateKioskBackgroundImage - DB not available');
    return false;
  }
  try {

    // Get raw settings from database without merging defaults
    const location = await db.select().from(schema.locations).where(eq(schema.locations.id, locationId)).limit(1);
    if (location.length === 0) {
      console.error('[DEBUG] updateKioskBackgroundImage - Location not found:', locationId);
      return false;
    }


    const currentSettings = readLocationSettings(location[0].kioskSettings) ?? getDefaultKioskSettings();

    const updatedSettings: LocationSettings = {
      ...currentSettings,
      background: {
        ...currentSettings.background,
        type: 'image',
        imageUrl,
        presetKey: null,
        blur: Math.min(Math.max(blur, 0), 24),
        dim: Math.min(Math.max(dim, 0), 70),
      }
    };


    const now = new Date().toISOString();
    await db.update(schema.locations).set({ kioskSettings: JSON.stringify(updatedSettings), updatedAt: now }).where(eq(schema.locations.id, locationId));

    return true;
  } catch (error) {
    console.error("[Database] Failed to update background image:", error);
    return false;
  }
}

export async function resetKioskBackground(locationId: number, presetKey: string = 'dojo-warm-lights'): Promise<boolean> {
  const db = await getDb();
  if (!db) return false;
  try {
    // Get raw settings from database without merging defaults
    const location = await db.select().from(schema.locations).where(eq(schema.locations.id, locationId)).limit(1);
    if (location.length === 0) return false;

    const currentSettings = readLocationSettings(location[0].kioskSettings) ?? getDefaultKioskSettings();

    const updatedSettings: LocationSettings = {
      ...currentSettings,
      background: {
        type: 'preset',
        presetKey,
        blur: 0,
        dim: 0,
        vignette: false,
      },
    };
    await db.update(schema.locations).set({  kioskSettings: JSON.stringify(updatedSettings), updatedAt:new Date().toISOString()  }).where(eq(schema.locations.id, locationId));
    return true;
  } catch (error) {
    console.error("[Database] Failed to reset background:", error);
    return false;
  }
}

export async function updateKioskBackgroundEffects(locationId: number, blur: number, dim: number): Promise<boolean> {
  const db = await getDb();
  if (!db) return false;
  try {
    const location = await db.select().from(schema.locations).where(eq(schema.locations.id, locationId)).limit(1);
    if (location.length === 0) return false;

    const currentSettings = readLocationSettings(location[0].kioskSettings) ?? getDefaultKioskSettings();

    const updatedSettings: LocationSettings = {
      ...currentSettings,
      background: {
        ...currentSettings.background,
        blur: Math.min(Math.max(blur, 0), 24),
        dim: Math.min(Math.max(dim, 0), 70),
      }
    };
    await db.update(schema.locations).set({  kioskSettings: JSON.stringify(updatedSettings), updatedAt:new Date().toISOString()  }).where(eq(schema.locations.id, locationId));
    return true;
  } catch (error) {
    console.error("[Database] Failed to update background effects:", error);
    return false;
  }
}

export async function updateLocationKioskTheme(locationId: number, mode: string, primaryColor: string, accentColor: string): Promise<boolean> {
  const db = await getDb();
  if (!db) return false;
  try {
    const currentSettings = await getKioskSettingsByLocationId(locationId);
    const updatedSettings: LocationSettings = {
      ...currentSettings,
      theme: { mode, primaryColor, accentColor }
    };
    await db.update(schema.locations).set({  kioskSettings: JSON.stringify(updatedSettings), updatedAt:new Date().toISOString()  }).where(eq(schema.locations.id, locationId));
    return true;
  } catch (error) {
    console.error("[Database] Failed to update theme:", error);
    return false;
  }
}

// ===== Kiosk Background Management =====

/**
 * Get all active preset backgrounds
 */
export async function getPresetBackgrounds() {
  const db = await getDb();
  if (!db) return [];
  try {
    const { presetBackgrounds } = await import("../drizzle/schema");
    const backgrounds = await db
      .select()
      .from(presetBackgrounds)
      .where(eq(presetBackgrounds.isActive, 1))
      .orderBy(presetBackgrounds.sortOrder);
    return backgrounds;
  } catch (error) {
    console.error("[Database] Failed to get preset backgrounds:", error);
    return [];
  }
}

/**
 * Get a specific preset background by key
 */
export async function getPresetBackgroundByKey(key: string) {
  const db = await getDb();
  if (!db) return null;
  try {
    const { presetBackgrounds } = await import("../drizzle/schema");
    const result = await db
      .select()
      .from(presetBackgrounds)
      .where(eq(presetBackgrounds.key, key))
      .limit(1);
    return result.length > 0 ? result[0] : null;
  } catch (error) {
    console.error("[Database] Failed to get preset background:", error);
    return null;
  }
}

/**
 * Update location background settings
 */
export async function updateLocationBackground(
  locationId: number,
  backgroundSettings: {
    source: "preset" | "custom";
    presetKey?: string | null;
    customUrl?: string | null;
    blur?: number;
    dim?: number;
  }
): Promise<boolean> {
  const db = await getDb();
  if (!db) return false;
  try {
    const currentSettings = await getKioskSettingsByLocationId(locationId);
    const previousBackground: LocationBackground = currentSettings.background;
    const updatedSettings: LocationSettings = {
      ...currentSettings,
      background: {
        type: backgroundSettings.source,
        presetKey: backgroundSettings.presetKey || null,
        imageUrl: backgroundSettings.customUrl || undefined,
        blur: backgroundSettings.blur ?? 0,
        dim: backgroundSettings.dim ?? 0,
        vignette: previousBackground.vignette ?? false,
      },
    };
    await db
      .update(schema.locations)
      .set({
        kioskSettings: JSON.stringify(updatedSettings),
        updatedAt:new Date().toISOString(),
       })
      .where(eq(schema.locations.id, locationId));
    return true;
  } catch (error) {
    console.error("[Database] Failed to update background:", error);
    return false;
  }
}

/**
 * Map preset keys to actual image URLs
 */
function resolvePresetUrl(presetKey: string | null | undefined): string | undefined {
  if (!presetKey) return undefined;

  const presets: Record<string, string> = {
    'dojo-warm-lights': 'https://images.unsplash.com/photo-1534438327276-14e5300c3a48?w=1920&q=80',
    'clean-modern-gym': 'https://images.unsplash.com/photo-1534438327276-14e5300c3a48?w=1920&q=80',
    'kids-class-bright': 'https://images.unsplash.com/photo-1517836357463-d25ddfcbf042?w=1920&q=80',
    'debug-neon': 'https://images.unsplash.com/photo-1459749411175-04bf5292ceea?w=1920&q=80', // Bright neon-like image for testing
  };

  return presets[presetKey] || presets['dojo-warm-lights'];
}

/**
 * Get location background with fallback logic
 * Returns: location background → org default → global default
 */
export async function getLocationBackgroundWithFallback(
  locationId: number,
  organizationId?: number | null
): Promise<LocationBackground> {
  const db = await getDb();
  if (!db) {
    console.error('[DEBUG] getLocationBackgroundWithFallback - DB not available');
    return getDefaultKioskSettings().background;
  }

  try {
    const [location] = await db.select({settings:schema.locations.kioskSettings})
      .from(schema.locations).where(eq(schema.locations.id, locationId)).limit(1);
    const background = readLocationSettings(location?.settings)?.background;
    if (background?.imageUrl) return background;
    if (background?.customUrl) return { ...background, imageUrl: background.customUrl };
    if (background?.presetKey) return {
      ...background, imageUrl: resolvePresetUrl(background.presetKey),
    };

    if (organizationId) {
      const org = await getOrganizationKioskSettings(organizationId);
      if (org?.background?.imageUrl || org?.background?.presetKey) return org.background;
    }

    // Fallback to global default
    return getDefaultKioskSettings().background;
  } catch (error) {
    console.error("[Database] Failed to get background with fallback:", error);
    return getDefaultKioskSettings().background;
  }
}

/**
 * Get organization-level kiosk settings (if stored separately)
 * For now, returns null - can be extended if org-level settings are added
 */
async function getOrganizationKioskSettings(organizationId: number): Promise<LocationSettings | null> {
  // TODO: Implement if organization-level kiosk settings table is added
  return null;
}

/**
 * Remove custom background and revert to preset
 */
export async function removeCustomBackground(locationId: number): Promise<boolean> {
  const db = await getDb();
  if (!db) return false;
  try {
    const currentSettings = await getKioskSettingsByLocationId(locationId);
    const updatedSettings: LocationSettings = {
      ...currentSettings,
      background: {
        type: "preset",
        presetKey: "dojo-warm-lights", // Default preset
        blur: 0,
        dim: 0,
        vignette: false,
      },
    };
    await db
      .update(schema.locations)
      .set({
        kioskSettings: JSON.stringify(updatedSettings),
        updatedAt:new Date().toISOString(),
       })
      .where(eq(schema.locations.id, locationId));
    return true;
  } catch (error) {
    console.error("[Database] Failed to remove custom background:", error);
    return false;
  }
}

/**
 * Kai Student Lookup Functions
 * These functions provide rich student data for Kai chat interactions
 */

export async function searchStudentsForKai(query: string, organizationId: number, locationId?: number | null) {
  console.log('[searchStudentsForKai] Query:', query, 'OrgId:', organizationId, 'LocationId:', locationId);
  const db = await getDb();
  if (!db) {
    console.log('[searchStudentsForKai] Database not available');
    return [];
  }
  
  const { students } = await import("../drizzle/schema");
  const { or, like, sql, and, eq } = await import("drizzle-orm");
  
  const searchPattern = `%${query}%`;
  
  // Search conditions
  const searchConditions = or(
    like(students.firstName, searchPattern),
    like(students.lastName, searchPattern),
    like(students.email, searchPattern),
    like(students.phone, searchPattern),
    sql`CONCAT(${students.firstName}, ' ', ${students.lastName}) LIKE ${searchPattern}`
  );
  
  // Apply organization filter (and location if provided)
  const whereCondition = locationId
    ? and(eq(students.organizationId, organizationId), searchConditions)
    : and(eq(students.organizationId, organizationId), searchConditions);
  
  const results = await db.select({
    id: students.id,
    fullName: sql<string>`CONCAT(${students.firstName}, ' ', ${students.lastName})`,
    photoUrl: students.photoUrl,
    program: students.program,
    rank: students.beltRank,
    status: students.status,
  }).from(students).where(whereCondition).limit(10);
  
  console.log('[searchStudentsForKai] Results count:', results.length);
  return results;
}

export async function getStudentCardForKai(studentId: number, organizationId: number, locationId?: number | null) {
  console.log('[getStudentCardForKai] StudentId:', studentId, 'OrgId:', organizationId);
  const db = await getDb();
  if (!db) {
    console.log('[getStudentCardForKai] Database not available');
    return null;
  }
  
  const { students, studentAttendance } = await import("../drizzle/schema");
  const { eq, and, gte, sql } = await import("drizzle-orm");
  
  // Get student basic info
  const studentResult = await db.select().from(students)
    .where(and(eq(students.id, studentId), eq(students.organizationId, organizationId)))
    .limit(1);
  
  if (studentResult.length === 0) {
    console.log('[getStudentCardForKai] Student not found');
    return null;
  }
  
  const student = studentResult[0];
  
  // Calculate attendance last 30 days
  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
  const thirtyDaysAgoStr = thirtyDaysAgo.toISOString();
  
  const attendanceResult = await db.select({
    count: sql<number>`COUNT(*)`,
  }).from(studentAttendance)
    .where(and(
      eq(studentAttendance.studentId, studentId),
      eq(studentAttendance.status, 'attended'),
      gte(studentAttendance.classDate, thirtyDaysAgoStr)
    ));
  
  const attendance30Days = attendanceResult[0]?.count || 0;
  
  // Get last check-in
  const lastCheckInResult = await db.select({
    checkedInAt: studentAttendance.checkedInAt,
  }).from(studentAttendance)
    .where(and(
      eq(studentAttendance.studentId, studentId),
      eq(studentAttendance.status, 'attended')
    ))
    .orderBy(sql`${studentAttendance.checkedInAt} DESC`)
    .limit(1);
  
  const lastCheckIn = lastCheckInResult[0]?.checkedInAt || null;
  
  // Calculate alerts
  const alerts: string[] = [];
  
  // Check if absent for 14+ days
  if (lastCheckIn) {
    const lastCheckInDate = new Date(lastCheckIn);
    const daysSinceLastCheckIn = Math.floor((Date.now() - lastCheckInDate.getTime()) / (1000 * 60 * 60 * 24));
    if (daysSinceLastCheckIn >= 14) {
      alerts.push(`${daysSinceLastCheckIn} days absent`);
    }
  }
  
  // Check status
  if (student.status === 'Inactive') {
    alerts.push('Inactive status');
  } else if (student.status === 'On Hold') {
    alerts.push('On hold');
  }
  
  return {
    id: student.id,
    fullName: `${student.firstName} ${student.lastName}`,
    photoUrl: student.photoUrl,
    rank: student.beltRank,
    program: student.program,
    status: student.status,
    lastCheckIn,
    attendance30Days,
    membershipPlan: student.membershipStatus,
    balanceDue: null, // TODO: Calculate from billing system
    alerts,
  };
}

export async function getStudentDetailsForKai(studentId: number, organizationId: number, locationId?: number | null) {
  console.log('[getStudentDetailsForKai] StudentId:', studentId, 'OrgId:', organizationId);
  const db = await getDb();
  if (!db) {
    console.log('[getStudentDetailsForKai] Database not available');
    return null;
  }
  
  const { students, studentAttendance } = await import("../drizzle/schema");
  const { eq, and, desc } = await import("drizzle-orm");
  
  // Get full student info
  const studentResult = await db.select().from(students)
    .where(and(eq(students.id, studentId), eq(students.organizationId, organizationId)))
    .limit(1);
  
  if (studentResult.length === 0) {
    return null;
  }
  
  const student = studentResult[0];
  
  // Get recent attendance (last 10 records)
  const recentAttendance = await db.select().from(studentAttendance)
    .where(eq(studentAttendance.studentId, studentId))
    .orderBy(desc(studentAttendance.classDate))
    .limit(10);
  
  return {
    id: student.id,
    firstName: student.firstName,
    lastName: student.lastName,
    fullName: `${student.firstName} ${student.lastName}`,
    email: student.email,
    phone: student.phone,
    dateOfBirth: student.dateOfBirth,
    age: student.age,
    photoUrl: student.photoUrl,
    beltRank: student.beltRank,
    program: student.program,
    status: student.status,
    membershipStatus: student.membershipStatus,
    guardianName: student.guardianName,
    guardianRelationship: student.guardianRelationship,
    guardianPhone: student.guardianPhone,
    guardianEmail: student.guardianEmail,
    streetAddress: student.streetAddress,
    city: student.city,
    state: student.state,
    zipCode: student.zipCode,
    createdAt: student.createdAt,
    updatedAt: student.updatedAt,
    recentAttendance,
  };
}
