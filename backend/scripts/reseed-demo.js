#!/usr/bin/env node
// One-shot demo-data cleanup for the public demo accounts (#190).
//
// Replaces placeholder copy, mismatched display names, future dates and
// dangling cover references with the curated values from the issue, keeping
// the same login emails and project IDs so links/bookmarks keep working.
//
// Safety model (production data!):
//   * Dry-run by default. Nothing is written without --apply.
//   * Every document that will be modified or deleted is backed up first
//     (EJSON, one file per collection) under --backup-dir.
//   * --restore <dir> replays a backup: modified docs are replaced with
//     their pre-image, deleted docs are re-inserted.
//   * Post-apply verification asserts the acceptance criteria; any failure
//     exits non-zero AFTER printing what to check.
//
// Usage:
//   MONGODB_URL=mongodb+srv://... node backend/scripts/reseed-demo.js [--apply]
//   node backend/scripts/reseed-demo.js --apply --cover-photo-id <ObjectId>
//   node backend/scripts/reseed-demo.js --restore ./backups/reseed-<ts>
//
// Requires the `mongodb` package (already a backend dependency).
const fs = require("fs");
const path = require("path");
const { MongoClient, ObjectId, BSON } = require("mongodb");
const EJSON = BSON.EJSON;

const KEEP = {
  studentEmail: "abcstudent@gmail.com",
  collegeEmail: "abccollege@gmail.com",
  recruiterEmail: "abchr@gmail.com",
  studentName: "Demo Student",
  studentDescription: "Final-year CSE student.",
  studentSkills: ["MERN", "Python"],
  collegeDisplayName: "KMIT Placements Cell",
  recruiterName: "Demo Recruiter",
  recruiterCompany: "Schedio Talent",
};

const D = (isoDate) => new Date(`${isoDate}T00:00:00.000Z`);

// Verbatim replacement copy from #190 (DD/MM/YYYY in the issue).
const PROJECT_REWRITES = [
  {
    match: /^skill verification platform$/i,
    set: {
      Project_Name: "Skill Verification Platform",
      Description:
        "Take-home skill tests with auto-graded React + Node tasks. Recruiters can replay attempts and view rubric scores.",
      Skills: ["Express.js", "Node.js", "JavaScript", "React.js"],
      Domain: "Web Development",
      Date: D("2024-09-12"),
    },
  },
  {
    match: /^minios3connect$/i,
    set: {
      Project_Name: "Minio S3 Ingest Pipeline",
      Description:
        "Low-cost S3-compatible ingestion for event logs. Batch uploads, retries, and a React status dashboard.",
      Skills: ["Python", "React.js", "Bash"],
      Domain: "Software Development",
      Date: D("2024-04-20"),
    },
  },
  {
    match: /^smart health quote$/i,
    set: {
      Project_Name: "Smart Health Quote",
      Description:
        "Health-insurance quote estimator with BMI/age slabs and a Flask pricing API.",
      Skills: ["Flask", "React.js", "Python"],
      Domain: "Healthcare",
      Date: D("2025-10-15"),
    },
  },
  {
    match: /^lexbot.*$/i,
    set: {
      Project_Name: "LexBot \u2014 Campus Chatbot",
      Description:
        "RAG chatbot over campus docs with cited answers and an admin review queue.",
      Skills: ["Python", "JavaScript"],
      Domain: "Artificial Intelligence and Robotics",
      Date: D("2025-10-15"),
    },
  },
  {
    match: /^notion$/i,
    set: {
      Project_Name: "Campus Storefront",
      Description:
        "E-commerce storefront for campus merch: cart, UPI-mock checkout, order tracking.",
      Skills: ["JavaScript", "React.js", "Express.js"],
      Domain: "E-Commerce and Marketplace Development",
      Date: D("2024-09-12"),
    },
  },
];

const SOLAR_TITLE = /^solar/i;
const SOLAR_REWRITE = {
  Project_Name: "Solar Savings Calculator",
  Description:
    "Rooftop solar ROI calculator: location irradiance, subsidy slabs, payback chart.",
  Skills: ["HTML", "GCP"],
  Domain: "Web Development",
  Date: D("2024-04-20"),
};

// The 7th stub has no code and duplicates the platform name: identified by
// its placeholder description (never by title alone).
const STUB_DESCRIPTION = /it is a+ awesome project/i;

const usage = () => {
  console.log(`Usage (a MongoDB URL is required for every mode, including --restore):
  MONGODB_URL=<uri> node backend/scripts/reseed-demo.js [--apply] [--backup-dir <dir>] [--cover-photo-id <ObjectId>]
  MONGODB_URL=<uri> node backend/scripts/reseed-demo.js --restore <backup-dir>

Without --apply this only prints the planned changes (dry run).`);
};

const parseArgs = () => {
  const args = { apply: false, backupDir: null, coverPhotoId: null, restoreDir: null, url: process.env.MONGODB_URL || process.env.url || null };
  const rest = process.argv.slice(2);
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === "--apply") args.apply = true;
    else if (rest[i] === "--backup-dir") args.backupDir = rest[++i];
    else if (rest[i] === "--cover-photo-id") args.coverPhotoId = rest[++i];
    else if (rest[i] === "--restore") args.restoreDir = rest[++i];
    else if (rest[i] === "--url") args.url = rest[++i];
    else if (rest[i] === "--help" || rest[i] === "-h") { usage(); process.exit(0); }
    else { console.error(`Unknown arg: ${rest[i]}`); usage(); process.exit(2); }
  }
  if (!args.url) { console.error("Missing MongoDB URL: set MONGODB_URL or pass --url"); process.exit(2); }
  if (args.coverPhotoId && !ObjectId.isValid(args.coverPhotoId)) { console.error("Invalid --cover-photo-id"); process.exit(2); }
  return args;
};

const oid = (v) => (v instanceof ObjectId ? v : new ObjectId(String(v)));

async function restoreBackup(db, dir) {
  const manifestPath = path.join(dir, "manifest.json");
  if (!fs.existsSync(manifestPath)) throw new Error(`No manifest.json in ${dir}`);
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  let restored = 0;
  for (const entry of manifest.preimages) {
    const coll = db.collection(entry.collection);
    const docs = EJSON.parse(fs.readFileSync(path.join(dir, entry.file), "utf8"));
    for (const doc of docs) {
      await coll.replaceOne({ _id: oid(doc._id) }, doc, { upsert: true });
      restored++;
    }
  }
  console.log(JSON.stringify({ restored, from: dir }));
}

async function main() {
  const args = parseArgs();
  if (args.restoreDir) {
    const client = new MongoClient(args.url);
    try {
      await client.connect();
      await restoreBackup(client.db(), args.restoreDir);
    } finally {
      await client.close();
    }
    return;
  }

  const dryRun = !args.apply;
  const backupDir = args.backupDir || path.join(process.cwd(), "backups", `reseed-${new Date().toISOString().replace(/[:.]/g, "-")}`);
  const client = new MongoClient(args.url);
  const plan = { updates: [], deletes: [], warnings: [], verify: {} };
  const preimages = new Map(); // "coll:hex" -> doc

  const snapshot = async (collection, doc) => {
    if (!doc) return;
    // First snapshot wins: a doc touched twice (e.g. rewritten then
    // cover-fixed) must restore to its true pre-migration state, not an
    // intermediate value.
    const key = `${collection}:${String(doc._id)}`;
    if (!preimages.has(key)) preimages.set(key, { collection, doc });
  };

  try {
    await client.connect();
    const db = client.db();
    const students = db.collection("students");
    const colleges = db.collection("colleges");
    const recruiters = db.collection("head_recruiters");
    const projects = db.collection("projects");
    const files = db.collection("fs.files");

    // ---- accounts ----
    const student = await students.findOne({ email_address: KEEP.studentEmail });
    if (!student) throw new Error(`Student ${KEEP.studentEmail} not found; aborting (email must stay untouched)`);
    const college = await colleges.findOne({ email_address: KEEP.collegeEmail });
    if (!college) throw new Error(`College ${KEEP.collegeEmail} not found; aborting`);
    const recruiter = await recruiters.findOne({ email_address: KEEP.recruiterEmail });
    if (!recruiter) throw new Error(`Recruiter ${KEEP.recruiterEmail} not found; aborting`);
    const oldCollegeName = college.college_name;
    const oldStudentName = student.student_name;
    // Both names cover pre- and post-rename docs depending on dry-run vs apply.
    const demoCollegeNames = [...new Set([oldCollegeName, KEEP.collegeDisplayName].filter(Boolean))];
    // Pre-run baselines: nothing but project docs may change count, and
    // recruiter bookmarks must be byte-identical afterwards.
    const countsBefore = {
      students: await students.countDocuments(),
      colleges: await colleges.countDocuments(),
      recruiters: await recruiters.countDocuments(),
      projects: await projects.countDocuments(),
    };
    const bookmarksBefore = JSON.stringify((recruiter.bookmarks || []).map(String));

    // ---- student rename (display fields only; email untouched) ----
    const studentSet = {};
    if (student.student_name !== KEEP.studentName) studentSet.student_name = KEEP.studentName;
    if (student.Description !== KEEP.studentDescription) studentSet.Description = KEEP.studentDescription;
    if (JSON.stringify(student.skills || []) !== JSON.stringify(KEEP.studentSkills)) studentSet.skills = KEEP.studentSkills;
    // The demo student always belongs to the demo college: normalize the link
    // explicitly so it survives the rename even if the stored value drifted.
    if (student.college_name !== KEEP.collegeDisplayName) studentSet.college_name = KEEP.collegeDisplayName;
    if (Object.keys(studentSet).length > 0) {
      await snapshot("students", student);
      plan.updates.push({ collection: "students", _id: String(student._id), set: studentSet });
      if (!dryRun) await students.updateOne({ _id: student._id }, { $set: studentSet });
    }

    // ---- college rename + cascade (college_name is a join key) ----
    if (!oldCollegeName) throw new Error("College doc has no college_name; aborting rather than bulk-matching undefined");
    if (college.college_name !== KEEP.collegeDisplayName) {
      await snapshot("colleges", college);
      plan.updates.push({ collection: "colleges", _id: String(college._id), set: { college_name: KEEP.collegeDisplayName } });
      if (!dryRun) await colleges.updateOne({ _id: college._id }, { $set: { college_name: KEEP.collegeDisplayName } });

      const linkedStudents = await students.find({ college_name: oldCollegeName }).project({ _id: 1 }).toArray();
      for (const s of linkedStudents) {
        const full = await students.findOne({ _id: s._id });
        await snapshot("students", full);
      }
      plan.updates.push({ collection: "students", filter: { college_name: oldCollegeName }, set: { college_name: KEEP.collegeDisplayName }, matched: linkedStudents.length });
      if (!dryRun && linkedStudents.length > 0) {
        await students.updateMany({ college_name: oldCollegeName }, { $set: { college_name: KEEP.collegeDisplayName } });
      }
      const linkedProjects = await projects.find({ College: oldCollegeName }).project({ _id: 1 }).toArray();
      for (const p of linkedProjects) {
        const full = await projects.findOne({ _id: p._id });
        await snapshot("projects", full);
      }
      plan.updates.push({ collection: "projects", filter: { College: oldCollegeName }, set: { College: KEEP.collegeDisplayName }, matched: linkedProjects.length });
      if (!dryRun && linkedProjects.length > 0) {
        await projects.updateMany({ College: oldCollegeName }, { $set: { College: KEEP.collegeDisplayName } });
      }
    } else {
      plan.warnings.push("college_name already canonical; no rename needed");
    }
    const collegeName = KEEP.collegeDisplayName;

    // ---- recruiter rename (display fields only) ----
    const recruiterSet = {};
    if (recruiter.hr_name !== KEEP.recruiterName) recruiterSet.hr_name = KEEP.recruiterName;
    if (recruiter.company_name !== KEEP.recruiterCompany) recruiterSet.company_name = KEEP.recruiterCompany;
    if (Object.keys(recruiterSet).length > 0) {
      await snapshot("head_recruiters", recruiter);
      plan.updates.push({ collection: "head_recruiters", _id: String(recruiter._id), set: recruiterSet });
      if (!dryRun) await recruiters.updateOne({ _id: recruiter._id }, { $set: recruiterSet });
    }
    plan.verify.recruiterBookmarksKept = (recruiter.bookmarks || []).length;

    // ---- project rewrites (KMIT scope only) ----
    const kmitProjects = await projects.find({ College: { $in: [oldCollegeName, collegeName] } }).toArray();
    const byTitle = (re) => kmitProjects.filter((p) => re.test(String(p.Project_Name || "")));
    const matchedIds = new Set();
    for (const rule of PROJECT_REWRITES) {
      const found = byTitle(rule.match).filter((p) => !matchedIds.has(String(p._id)));
      if (found.length === 0) {
        plan.warnings.push(`No KMIT project matched ${rule.match}; skipped`);
        continue;
      }
      if (found.length > 1) plan.warnings.push(`${rule.match} matched ${found.length} docs; updating all`);
      for (const p of found) {
        matchedIds.add(String(p._id));
        await snapshot("projects", p);
        plan.updates.push({ collection: "projects", _id: String(p._id), set: rule.set, title: `${p.Project_Name} -> ${rule.set.Project_Name}` });
        if (!dryRun) await projects.updateOne({ _id: p._id }, { $set: rule.set });
      }
    }

    // ---- solar duplicates: keep highest Likes (tie: oldest _id) ----
    const solars = byTitle(SOLAR_TITLE).filter((p) => !matchedIds.has(String(p._id)));
    if (solars.length === 0) {
      plan.warnings.push("No solar duplicates found; nothing to deduplicate");
    } else {
      solars.sort((a, b) => (b.Likes || 0) - (a.Likes || 0) || String(a._id).localeCompare(String(b._id)));
      const [keeper, ...dupes] = solars;
      matchedIds.add(String(keeper._id));
      await snapshot("projects", keeper);
      plan.updates.push({ collection: "projects", _id: String(keeper._id), set: SOLAR_REWRITE, title: `${keeper.Project_Name} -> ${SOLAR_REWRITE.Project_Name} (keeper, Likes=${keeper.Likes || 0})` });
      if (!dryRun) await projects.updateOne({ _id: keeper._id }, { $set: SOLAR_REWRITE });
      for (const d of dupes) {
        await snapshot("projects", d);
        plan.deletes.push({ collection: "projects", _id: String(d._id), title: d.Project_Name });
      }
    }

    // ---- Schedio stub: identified by placeholder description, never title alone ----
    const stubs = kmitProjects.filter((p) => !matchedIds.has(String(p._id)) && STUB_DESCRIPTION.test(String(p.Description || "")));
    if (stubs.length === 0) {
      plan.warnings.push("No Schedio stub matched by placeholder description; nothing deleted");
    }
    for (const s of stubs) {
      matchedIds.add(String(s._id));
      await snapshot("projects", s);
      plan.deletes.push({ collection: "projects", _id: String(s._id), title: s.Project_Name });
    }

    // ---- delete dupes + stub, prune dangling references (demo-college scope) ----
    // Snapshot prune targets first so restore re-links exactly what was cut.
    // Scoped to both college names: in dry-run nothing is renamed yet, while
    // an apply run has already renamed — either way the same docs match.
    const deleteIds = [...new Set(plan.deletes.map((d) => d._id))].map((id) => new ObjectId(id));
    if (deleteIds.length > 0) {
      const pruneScope = { college_name: { $in: demoCollegeNames } };
      const toPrune = await students.find({ ...pruneScope, $or: [{ projects: { $in: deleteIds } }, { likes: { $in: deleteIds } }] }).toArray();
      for (const s of toPrune) await snapshot("students", s);
      if (!dryRun) {
        await projects.deleteMany({ _id: { $in: deleteIds } });
        const pruneStudentsProjects = await students.updateMany(pruneScope, { $pull: { projects: { $in: deleteIds } } });
        const pruneStudentsLikes = await students.updateMany(pruneScope, { $pull: { likes: { $in: deleteIds } } });
        plan.pruned = { studentsProjects: pruneStudentsProjects.modifiedCount, studentsLikes: pruneStudentsLikes.modifiedCount };
      } else {
        plan.pruned = { studentsProjects: "would-prune", studentsLikes: "would-prune", scopedTo: pruneScope };
      }
    }

    // ---- cover photos: keep working ones, clear dangling ones ----
    let coverOverride = null;
    if (args.coverPhotoId) {
      coverOverride = new ObjectId(args.coverPhotoId);
      const exists = await files.findOne({ _id: coverOverride });
      if (!exists) throw new Error(`--cover-photo-id ${args.coverPhotoId} not found in GridFS; aborting`);
    }
    const afterProjects = dryRun
      ? kmitProjects.filter((p) => !deleteIds.some((id) => String(id) === String(p._id)))
      : await projects.find({ College: collegeName }).toArray();
    let coversKept = 0;
    let coversCleared = 0;
    for (const p of afterProjects) {
      if (!p.photo) continue;
      let fileId = null;
      try {
        fileId = p.photo instanceof ObjectId ? p.photo : new ObjectId(String(p.photo));
      } catch { fileId = null; }
      const exists = fileId ? await files.findOne({ _id: fileId }) : null;
      if (!exists) {
        const current = await projects.findOne({ _id: p._id });
        if (current) await snapshot("projects", current);
        plan.updates.push({ collection: "projects", _id: String(p._id), set: { photo: coverOverride }, note: `dangling cover ${String(p.photo)} -> ${coverOverride ? "override" : "null (initials fallback)"}` });
        coversCleared++;
        if (!dryRun) await projects.updateOne({ _id: p._id }, { $set: { photo: coverOverride } });
      } else {
        coversKept++;
      }
    }
    plan.verify.covers = { kept: coversKept, cleared: coversCleared };

    // ---- student team-name copies follow the rename (demo-college scope) ----
    if (oldStudentName && oldStudentName !== KEEP.studentName) {
      for (const p of await projects.find({ College: { $in: demoCollegeNames }, "Students.stuname": oldStudentName }).toArray()) {
        await snapshot("projects", p);
      }
      const res = dryRun
        ? { modifiedCount: `(would update stuname '${oldStudentName}' within ${demoCollegeNames.join(" / ")})` }
        : await projects.updateMany(
          { College: { $in: demoCollegeNames }, "Students.stuname": oldStudentName },
          { $set: { "Students.$[el].stuname": KEEP.studentName } },
          { arrayFilters: [{ "el.stuname": oldStudentName }] }
        );
      plan.updates.push({ collection: "projects", filter: { College: { $in: demoCollegeNames }, "Students.stuname": oldStudentName }, note: `stuname '${oldStudentName}' -> '${KEEP.studentName}'`, modified: res.modifiedCount });
    }

    // ---- write backup (real runs and dry runs alike, so --restore always has the pre-image) ----
    const backupEntries = [...preimages.values()];
    const byColl = {};
    for (const { collection, doc } of backupEntries) {
      (byColl[collection] = byColl[collection] || []).push(doc);
    }
    fs.mkdirSync(backupDir, { recursive: true });
    const manifest = { preimages: [], createdAt: new Date().toISOString(), dryRun };
    for (const [collection, docs] of Object.entries(byColl)) {
      const name = `${collection}.ejson`;
      fs.writeFileSync(path.join(backupDir, name), EJSON.stringify(docs, { relaxed: false }));
      manifest.preimages.push({ collection, file: name });
    }
    manifest.counts = { snapshots: backupEntries.length };
    fs.writeFileSync(path.join(backupDir, "manifest.json"), JSON.stringify(manifest, null, 2));
    fs.writeFileSync(path.join(backupDir, "plan.json"), JSON.stringify(plan, null, 2));
    plan.backupDir = backupDir;

    // ---- verification (acceptance criteria) ----
    const v = {};
    v.studentName = (await students.findOne({ email_address: KEEP.studentEmail }))?.student_name;
    v.studentEmailUnchanged = !!await students.findOne({ email_address: KEEP.studentEmail });
    const collegeNow = await colleges.findOne({ email_address: KEEP.collegeEmail });
    v.collegeName = collegeNow?.college_name;
    const recruiterNow = await recruiters.findOne({ email_address: KEEP.recruiterEmail });
    v.recruiterName = recruiterNow?.hr_name;
    v.recruiterCompany = recruiterNow?.company_name;
    v.recruiterBookmarksKept = (recruiterNow?.bookmarks || []).length;
    const counts = {
      students: await students.countDocuments(),
      colleges: await colleges.countDocuments(),
      recruiters: await recruiters.countDocuments(),
      projects: await projects.countDocuments(),
    };
    v.counts = counts;
    const kmit2024 = await projects.countDocuments({
      College: v.collegeName,
      Date: { $gte: new Date("2024-01-01T00:00:00.000Z"), $lt: new Date("2025-01-01T00:00:00.000Z") },
    });
    const kmitList = await projects.countDocuments({ College: v.collegeName });
    v.kmit2024Count = kmit2024;
    v.kmitTotal = kmitList;
    const future = await projects.countDocuments({ College: v.collegeName, Date: { $gt: new Date() } });
    v.kmitFutureDated = future;
    const withPhoto = await projects.find({ College: v.collegeName, photo: { $ne: null } }).project({ photo: 1 }).toArray();
    let dangling = 0;
    for (const p of withPhoto) {
      let fid = null;
      try { fid = p.photo instanceof ObjectId ? p.photo : new ObjectId(String(p.photo)); } catch {}
      if (!fid || !(await files.findOne({ _id: fid }))) dangling++;
    }
    v.kmitDanglingCovers = dangling;
    const stubLeft = await projects.countDocuments({ College: v.collegeName, Description: STUB_DESCRIPTION });
    v.kmitStubRemaining = stubLeft;
    // Independent agreement check: count 2024 in JS from fetched dates and
    // require it to equal the MongoDB count (catches filter-shape mistakes
    // in either query path instead of comparing a query to itself).
    const kmitDates = (await projects.find({ College: v.collegeName }).project({ Date: 1 }).toArray())
      .map((p) => p.Date instanceof Date ? p.Date : new Date(p.Date));
    v.kmit2024CountJs = kmitDates.filter((d) => !Number.isNaN(d.getTime()) && d.getUTCFullYear() === 2024).length;
    // No dangling project refs anywhere in the demo college after pruning.
    const allProjectIds = new Set((await projects.find({}).project({ _id: 1 }).toArray()).map((p) => String(p._id)));
    const danglingRefs = [];
    for (const s of await students.find({ college_name: { $in: demoCollegeNames } }).project({ email_address: 1, projects: 1, likes: 1 }).toArray()) {
      for (const key of ["projects", "likes"]) {
        for (const id of s[key] || []) {
          if (id && !allProjectIds.has(String(id))) danglingRefs.push(`${s.email_address}.${key}:${String(id)}`);
        }
      }
    }
    v.danglingRefs = danglingRefs;
    plan.verify = { ...plan.verify, ...v };

    const failures = [];
    if (v.studentName !== KEEP.studentName) failures.push(`student name is ${JSON.stringify(v.studentName)}`);
    if (v.collegeName !== KEEP.collegeDisplayName) failures.push(`college name is ${JSON.stringify(v.collegeName)}`);
    if (v.recruiterName !== KEEP.recruiterName) failures.push(`recruiter name is ${JSON.stringify(v.recruiterName)}`);
    if (JSON.stringify((recruiterNow?.bookmarks || []).map(String)) !== bookmarksBefore) failures.push("recruiter bookmarks changed");
    if (counts.students !== countsBefore.students || counts.colleges !== countsBefore.colleges || counts.recruiters !== countsBefore.recruiters) {
      failures.push(`account counts changed: ${JSON.stringify({ before: countsBefore, after: counts })}`);
    }
    const expectedProjects = countsBefore.projects - deleteIds.length;
    if (!dryRun && counts.projects !== expectedProjects) failures.push(`projects count ${counts.projects}, expected ${expectedProjects} (deleted ${deleteIds.length})`);
    if (v.kmit2024Count !== v.kmit2024CountJs) failures.push(`2024 count disagreement: query=${v.kmit2024Count} js=${v.kmit2024CountJs}`);
    if (v.kmitFutureDated !== 0) failures.push(`${v.kmitFutureDated} demo-college projects still future-dated`);
    if (v.kmitDanglingCovers !== 0) failures.push(`${v.kmitDanglingCovers} demo-college projects still reference missing covers`);
    if (v.kmitStubRemaining !== 0) failures.push(`${v.kmitStubRemaining} Schedio stub docs remain`);
    if (v.danglingRefs.length > 0) failures.push(`dangling project refs remain: ${v.danglingRefs.join(", ")}`);
    plan.verifyFailures = failures;

    console.log(JSON.stringify({ dryRun, ...plan }, null, 2));
    if (!dryRun && failures.length > 0) {
      console.error(`VERIFICATION FAILED: ${failures.join("; ")} (changes were applied; restore with: MONGODB_URL=<uri> node backend/scripts/reseed-demo.js --restore ${backupDir})`);
      process.exitCode = 1;
    }
    if (dryRun) {
      console.error("Dry run only: re-run with --apply to write changes.");
    }
  } finally {
    await client.close();
  }
}

main().catch((err) => {
  console.error(`FAILED: ${err.message}`);
  process.exit(1);
});
