// One-time test data import; never sends email/SMS or invokes lead automations.
// The selected account is matched by its normalized email hash, not a plaintext identifier.
import mysql from "mysql2/promise";
const TARGET_ACCOUNT_HASH = "534545ea33d3da74644aa857c96e1064909afd1abee32c8c6a2ab55c5d206f24";
const TAG = "DF_ORBIT_TEST_20261213";
const SOURCE = "Fictitious - Lead Orbit Test";
const FIRST = ["Avery","Jordan","Riley","Morgan","Casey","Taylor","Alex","Cameron","Parker","Quinn"];
const LAST = ["Bennett","Rivera","Santos","Morgan","Hayes","Brooks","Reed","Carter","Patel","Kim"];
const STAGES = [
  { count:25, status:"Enrolled", stage:"won", score:95 },
  { count:12, status:"Attempting Contact", stage:"contacted", score:45 },
  { count:12, status:"Contact Made", stage:"contacted", score:65 },
  { count:10, status:"Intro Scheduled", stage:"trial_scheduled", score:80 },
  { count:8, status:"Offer Presented", stage:"proposal_sent", score:85 },
  { count:8, status:"Nurture", stage:"contacted", score:55 },
  { count:18, status:"New Lead", stage:"new", score:25 },
  { count:7, status:"Lost/Winback", stage:"lost", score:10 },
];
async function main(){
  if(!process.env.DATABASE_URL) { console.log("[ORBIT-SEED] NOT_SEEDED: DATABASE_URL unavailable"); return; }
  let db,locked=false,inTx=false;
  try{
    db=await mysql.createConnection({uri:process.env.DATABASE_URL,connectTimeout:8000});
    const [lock]=await db.execute("SELECT GET_LOCK(?, 7) AS acquired",[TAG]);
    if(Number(lock[0]?.acquired)!==1) {console.log("[ORBIT-SEED] NOT_SEEDED: lock unavailable");return;}
    locked=true;
    const [users]=await db.execute("SELECT id FROM users WHERE SHA2(LOWER(TRIM(email)), 256) = ?",[TARGET_ACCOUNT_HASH]);
    if(users.length!==1){console.log("[ORBIT-SEED] NOT_SEEDED: account match count="+users.length);return;}
    const [orgs]=await db.execute("SELECT DISTINCT o.id, o.name, ou.isPrimary FROM organization_users ou JOIN organizations o ON o.id=ou.organizationId WHERE ou.userId=? AND ou.role IN ('owner','admin')",[users[0].id]);
    const primaries=orgs.filter(o=>Number(o.isPrimary)===1);
    const org=primaries.length===1?primaries[0]:orgs.length===1?orgs[0]:null;
    if(!org){console.log("[ORBIT-SEED] NOT_SEEDED: ambiguous or missing authorized organization; membership count="+orgs.length);return;}
    await db.beginTransaction();inTx=true;
    const [[existing]]=await db.execute("SELECT COUNT(*) AS n FROM leads WHERE organizationId=? AND source=? AND notes LIKE ?",[org.id,SOURCE,TAG+"%"]);
    const n=Number(existing.n);
    if(n!==0&&n!==100){await db.rollback();inTx=false;console.log("[ORBIT-SEED] NOT_SEEDED: existing partial batch count="+n);return;}
    if(n===0){
      const records=[];let i=0;
      for(const g of STAGES)for(let j=0;j<g.count;j++){
        const k=i++;
        records.push([FIRST[k%10],LAST[Math.floor(k/10)],null,null,g.stage,SOURCE,TAG+": FICTIONAL sample lead for UI testing; no contact details. Do not contact.",g.status,g.score,org.id]);
      }
      if(records.length!==100)throw new Error("wrong batch size");
      const [insert]=await db.query("INSERT INTO leads (firstName,lastName,email,phone,stage,source,notes,status,leadScore,organizationId) VALUES ?",[records]);
      if(insert.affectedRows!==100)throw new Error("unexpected insert count");
    }
    const [counts]=await db.execute("SELECT status,COUNT(*) AS n FROM leads WHERE organizationId=? AND source=? AND notes LIKE ? GROUP BY status",[org.id,SOURCE,TAG+"%"]);
    const total=counts.reduce((a,c)=>a+Number(c.n),0);
    if(total!==100)throw new Error("batch verification failed");
    await db.commit();inTx=false;
    console.log("[ORBIT-SEED] VERIFIED count="+total+" inserted="+(n===0?100:0)+" organization="+JSON.stringify(org.name)+" statuses="+JSON.stringify(counts));
  }catch(e){
    if(inTx)try{await db.rollback()}catch{}
    console.log("[ORBIT-SEED] NOT_SEEDED: "+(e?.code||e?.name||"error"));
  }finally{
    if(locked)try{await db.execute("SELECT RELEASE_LOCK(?)",[TAG])}catch{}
    if(db)try{await db.end()}catch{}
  }
}
await main();
