#!/usr/bin/env node
// One-shot demo-data reseed for #190.
//
// Replaces placeholder copy, mismatched display names, future dates and
// dangling cover references with the curated values from the issue, keeping
// the same login emails and project IDs so links/bookmarks keep working.
//
// Safety model (production data):
//   * Dry-run by default (MONGODB_URL is still required: the plan is built
//     from live data). No database writes and no disk writes without --apply.
//   * --apply writes EJSON backups FIRST (one file per collection under a
//     timestamped dir), then applies; plan.json is written after verify so
//     the audited plan reflects the final state. --restore <dir> replays
//     a backup.
//   * Backup/restore paths resolve under the repo root regardless of cwd,
//     so the same relative dir works from anywhere; reusing a non-empty
//     backup dir requires --force.
//   * Every verification below runs in both modes; a failed check fails the
//     apply, while in dry-run failures are listed as the gaps --apply closes.
//
// Usage (a MongoDB URL is required for every mode, including --restore):
//   MONGODB_URL=<uri> node backend/scripts/reseed-demo.js [--backup-dir <dir>] [--cover-photo-id <ObjectId>]
//   MONGODB_URL=<uri> node backend/scripts/reseed-demo.js --apply [--backup-dir <dir>] [--cover-photo-id <ObjectId>]
//   MONGODB_URL=<uri> node backend/scripts/reseed-demo.js --restore <backup-dir>
//
// Backup dirs resolve under the repo root regardless of cwd; an explicit
// --backup-dir must be new (or empty) unless --force is given, so a second
// run can never silently overwrite true pre-images with post-migration
// ones. Refusing by default keeps --restore trustworthy.
//
// Requires the `mongodb` driver (already a backend dependency); run with
// node from anywhere (paths resolve from this file, not cwd).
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

// Verbatim replacement copy from #189 (DD/MM/YYYY in the issue).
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
      Project_Name: "LexBot — Campus Chatbot",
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
// its placeholder description, never by title alone.
const STUB_DESCRIPTION = /it is a+ awesome project/i;

// All hardcoded seed dates must live in the 2024-2025 window the issue
// mandates; fail fast on a typo instead of writing bad dates to prod.
for (const set of [...PROJECT_REWRITES.map((r) => r.set), SOLAR_REWRITE]) {
  const y = set.Date instanceof Date ? set.Date.getUTCFullYear() : NaN;
  if (!(y === 2024 || y === 2025)) {
    throw new Error(`Seed date out of 2024-2025 window: ${set.Project_Name} -> ${set.Date && set.Date.toISOString ? set.Date.toISOString() : set.Date}`);
  }
}

const usage = () => {
  console.log(`Usage (a MongoDB URL is required for every mode, including --restore):
  MONGODB_URL=<uri> node backend/scripts/reseed-demo.js [--backup-dir <dir>] [--cover-photo-id <ObjectId>]
  MONGODB_URL=<uri> node backend/scripts/reseed-demo.js --apply [--backup-dir <dir>] [--cover-photo-id <ObjectId>]
  MONGODB_URL=<uri> node backend/scripts/reseed-demo.js --restore <backup-dir>

Without --apply this only prints the planned changes (dry run, no writes
anywhere). --backup-dir defaults to a fresh timestamped dir; reusing a
non-empty dir requires --force.`);
};

const parseArgs = () => {
  const args = { apply: false, force: false, backupDir: null, coverPhotoId: null, restoreDir: null, url: process.env.MONGODB_URL || process.env.url || null };
  const takesValue = new Set(["--backup-dir", "--cover-photo-id", "--restore", "--url"]);
  const rest = process.argv.slice(2);
  for (let i = 0; i < rest.length; i++) {
    const flag = rest[i];
    if (takesValue.has(flag)) {
      const value = rest[i + 1];
      if (value === undefined || value.startsWith("--")) {
        console.error(`Missing value for ${flag}`);
        usage();
        process.exit(2);
      }
      if (flag === "--backup-dir") args.backupDir = value;
      else if (flag === "--cover-photo-id") args.coverPhotoId = value;
      else if (flag === "--restore") args.restoreDir = value;
      else if (flag === "--url") args.url = value;
      i++;
    } else if (flag === "--apply") args.apply = true;
    else if (flag === "--force") args.force = true;
    else if (flag === "--help" || flag === "-h") { usage(); process.exit(0); }
    else { console.error(`Unknown arg: ${flag}`); usage(); process.exit(2); }
  }
  if (!args.url) { console.error("Missing MongoDB URL: set MONGODB_URL (required for every mode, including --restore)"); process.exit(2); }
  if (args.coverPhotoId && !ObjectId.isValid(args.coverPhotoId)) { console.error("Invalid --cover-photo-id"); process.exit(2); }
  if (args.restoreDir && (args.apply || args.backupDir || args.coverPhotoId)) {
    console.error("Conflicting flags: --restore runs alone and ignores --apply/--backup-dir/--cover-photo-id; run it by itself: MONGODB_URL=<uri> node backend/scripts/reseed-demo.js --restore <dir>");
    process.exit(2);
  }
  return args;
};

const oid = (v) => (v instanceof ObjectId ? v : new ObjectId(String(v)));

// Repo root derived from this file's location, so backup paths do not
// depend on the caller's cwd (npm scripts run from backend/).
const repoRoot = (() => {
  // The script lives at <root>/backend/scripts/reseed-demo.js, so two levels
  // up is the repo root (verified via backend/package.json, which always
  // sits next to it). Falls back to cwd only outside a checkout.
  const candidate = path.resolve(__dirname, "..", "..");
  try {
    if (fs.existsSync(path.join(candidate, "backend", "package.json"))) return candidate;
  } catch { /* fall through */ }
  return process.cwd();
})();

const resolveBackupDir = (args) => {
  const stamp = `reseed-${new Date().toISOString().replace(/[:.]/g, "-")}`;
  const raw = args.backupDir || path.join("backups", stamp);
  const dir = path.isAbsolute(raw) ? raw : path.join(repoRoot, raw);
  if (fs.existsSync(dir) && fs.readdirSync(dir).length > 0 && !args.force) {
    console.error(`Refusing to reuse non-empty backup dir ${dir}: pre-images would be overwritten by post-migration state and --restore would stop reverting to the original. Pass --force to override or pick an empty dir.`);
    process.exit(2);
  }
  return dir;
};

// --restore accepts the same relative-or-absolute forms as --backup-dir,
// so the copy-paste round trip works from any cwd.
const resolveRestoreDir = (args) => {
  if (!args.restoreDir) return null;
  return path.isAbsolute(args.restoreDir) ? args.restoreDir : path.join(repoRoot, args.restoreDir);
};

async function restoreBackup(db, dir) {
  const manifestPath = path.join(dir, "manifest.json");
  if (!fs.existsSync(manifestPath)) throw new Error(`No manifest.json in ${dir}; nothing to restore`);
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
  const client = new MongoClient(args.url);
  const plan = { updates: [], deletes: [], warnings: [], verify: {}, verifyFailures: [] };
  try {
    await client.connect();
    const db = client.db();
    if (args.restoreDir) {
      await restoreBackup(db, resolveRestoreDir(args));
      return;
    }
    const dryRun = !args.apply;

    const students = db.collection("students");
    const colleges = db.collection("colleges");
    const recruiters = db.collection("head_recruiters");
    const projects = db.collection("projects");
    const files = db.collection("fs.files");

    // ---------- READ + SNAPSHOT + PLAN (no writes) ----------
    const preimages = new Map(); // "coll:hex" -> { collection, doc }
    const snapshot = (collection, doc) => {
      if (!doc) return;
      // First snapshot wins: a doc touched twice keeps its true pre-image,
      // so --restore replays the original state, not an intermediate one.
      const key = `${collection}:${String(doc._id)}`;
      if (!preimages.has(key)) preimages.set(key, { collection, doc });
    };

    const student = await students.findOne({ email_address: KEEP.studentEmail });
    if (!student) throw new Error(`Student ${KEEP.studentEmail} not found; aborting (email must stay untouched)`);
    const college = await colleges.findOne({ email_address: KEEP.collegeEmail });
    if (!college) throw new Error(`College ${KEEP.collegeEmail} not found; aborting`);
    if (!college.college_name) throw new Error("College doc has no college_name; aborting rather than bulk-matching undefined");
    const recruiter = await recruiters.findOne({ email_address: KEEP.recruiterEmail });
    if (!recruiter) throw new Error(`Recruiter ${KEEP.recruiterEmail} not found; aborting`);
    const oldCollegeName = college.college_name;
    const oldStudentName = student.student_name;
    const newCollegeName = KEEP.collegeDisplayName;
    // Scoped to both names: pre-rename state (dry-run view) and post-rename
    // state (apply view) match the same docs either way.
    const demoCollegeNames = [...new Set([oldCollegeName, newCollegeName].filter(Boolean))];
    snapshot("students", student);
    snapshot("colleges", college);
    snapshot("head_recruiters", recruiter);
    // All demo-college students: the cascade bulk update and the scoped
    // prune touch them, so snapshot pre-images beyond the abc account too.
    // (First snapshot wins, so this never clobbers true pre-images.)
    for (const s of await students.find({ college_name: { $in: demoCollegeNames } }).toArray()) {
      snapshot("students", s);
    }

    const countsBefore = {
      students: await students.countDocuments(),
      colleges: await colleges.countDocuments(),
      recruiters: await recruiters.countDocuments(),
      projects: await projects.countDocuments(),
    };
    const bookmarksBefore = JSON.stringify((recruiter.bookmarks || []).map(String));

    // All KMIT projects, snapshotted BEFORE any write touches them so the
    // backup holds true pre-images regardless of later renames.
    const kmitProjects = await projects.find({ College: { $in: demoCollegeNames } }).toArray();
    for (const p of kmitProjects) snapshot("projects", p);
    if (kmitProjects.length === 0) {
      throw new Error("No demo-college projects found; refusing to bless an empty scope (wrong DB or college rename already diverged?)");
    }
    const byTitle = (re) => kmitProjects.filter((p) => re.test(String(p.Project_Name || "")));
    const claimedByRewrite = (p) => PROJECT_REWRITES.some((r) => r.match.test(String(p.Project_Name || "")));
    const matchedIds = new Set();

    // Rewrite matches (plan only here).
    const rewriteMatches = [];
    const unmatchedRules = [];
    for (const rule of PROJECT_REWRITES) {
      const found = byTitle(rule.match).filter((p) => !matchedIds.has(String(p._id)));
      if (found.length === 0) {
        unmatchedRules.push(String(rule.match));
        continue;
      }
      if (found.length > 1) plan.warnings.push(`${rule.match} matched ${found.length} docs; updating all`);
      for (const p of found) {
        matchedIds.add(String(p._id));
        rewriteMatches.push({ doc: p, set: rule.set, title: `${p.Project_Name} -> ${rule.set.Project_Name}` });
      }
    }
    if (unmatchedRules.length > 0) {
      throw new Error(
        `Aborting: ${unmatchedRules.length} expected project(s) not found in the demo college, so the curated copy has nowhere to go: ${unmatchedRules.join("; ")}. Refusing to silently skip (re-run is safe once the data is present).`
      );
    }

    // Solar duplicates: keep highest Likes (tie: oldest _id). Rewrite rules
    // never match these titles, but exclude claimed docs defensively.
    const solarCands = byTitle(SOLAR_TITLE)
      .filter((p) => !claimedByRewrite(p) && !matchedIds.has(String(p._id)))
      .sort((a, b) => (b.Likes || 0) - (a.Likes || 0) || String(a._id).localeCompare(String(b._id)));
    if (solarCands.length === 0) {
      plan.warnings.push("No solar duplicates found; nothing to deduplicate");
    }
    const solarKeeper = solarCands[0] || null;
    const solarDupes = solarCands.slice(1);
    if (!solarKeeper) {
      throw new Error("Aborting: no solar-titled demo-college project found, so there is no keeper to rewrite and nothing safe to deduplicate.");
    }
    matchedIds.add(String(solarKeeper._id));

    // Schedio stub: placeholder description only, never title alone.
    const stubCands = kmitProjects.filter(
      (p) => !matchedIds.has(String(p._id)) && !claimedByRewrite(p) && STUB_DESCRIPTION.test(String(p.Description || ""))
    );
    if (stubCands.length === 0) plan.warnings.push("No Schedio stub matched by placeholder description; nothing to delete");
    const deleteDocs = [...solarDupes, ...stubCands];
    for (const d of deleteDocs) matchedIds.add(String(d._id));
    const deleteIds = deleteDocs.map((d) => d._id);

    // Abort before ANY write if anything outside the demo college references
    // a doc we are about to delete: leaving those dangling (or pruning
    // strangers' data) is worse than not running.
    if (deleteIds.length > 0) {
      const outsiders = await students
        .find({
          college_name: { $nin: demoCollegeNames },
          $or: [{ projects: { $in: deleteIds } }, { likes: { $in: deleteIds } }],
        })
        .project({ email_address: 1 })
        .toArray();
      if (outsiders.length > 0) {
        throw new Error(
          `Aborting: ${outsiders.length} non-demo student(s) reference docs slated for deletion: ` +
          outsiders.map((s) => s.email_address).join(", ")
        );
      }
    }

    // Cover check (read-only): keep working covers, clear dangling ones.
    let coverOverride = null;
    if (args.coverPhotoId) {
      coverOverride = new ObjectId(args.coverPhotoId);
      const exists = await files.findOne({ _id: coverOverride });
      if (!exists) throw new Error(`--cover-photo-id ${args.coverPhotoId} not found in GridFS; aborting`);
    }
    const coverFixes = [];
    for (const p of kmitProjects) {
      if (!p.photo) continue;
      let fileId = null;
      try { fileId = p.photo instanceof ObjectId ? p.photo : new ObjectId(String(p.photo)); } catch { fileId = null; }
      const exists = fileId ? await files.findOne({ _id: fileId }) : null;
      if (!exists) coverFixes.push(p);
    }

    // stuname copies that need renaming (demo-college scope).
    const stunameTargets = oldStudentName && oldStudentName !== KEEP.studentName
      ? kmitProjects.filter((p) => (p.Students || []).some((s) => s && s.stuname === oldStudentName))
      : [];

    // ---------- BACKUP BEFORE APPLY (apply only; a dry run writes nothing, anywhere) ----------
    // Manifest + pre-images land before the first mutation so a kill/crash/OOM
    // mid-run still leaves a complete restore point. plan.json is written
    // after verify (see below), so the audited plan reflects final state.
    let backupDir = null;
    if (!dryRun) {
      backupDir = resolveBackupDir(args);
      fs.mkdirSync(backupDir, { recursive: true });
      const byColl = {};
      for (const { collection, doc } of preimages.values()) {
        (byColl[collection] = byColl[collection] || []).push(doc);
      }
      const manifest = { preimages: [], createdAt: new Date().toISOString(), dryRun: false };
      for (const [collection, docs] of Object.entries(byColl)) {
        const name = `${collection}.ejson`;
        fs.writeFileSync(path.join(backupDir, name), EJSON.stringify(docs, { relaxed: false }));
        manifest.preimages.push({ collection, file: name });
      }
      manifest.counts = { snapshots: preimages.size };
      fs.writeFileSync(path.join(backupDir, "manifest.json"), JSON.stringify(manifest, null, 2));
      // plan.json is written after verify (see below), so the on-disk plan
      // always reflects the final applied state, not the pre-run intent.
    }
    plan.backupDir = backupDir;

    // ---------- APPLY (writes only with --apply) ----------
    if (!dryRun) {
      // Single student (identity by email; college link normalized too).
      const studentSet = {};
      if (student.student_name !== KEEP.studentName) studentSet.student_name = KEEP.studentName;
      if (student.Description !== KEEP.studentDescription) studentSet.Description = KEEP.studentDescription;
      if (JSON.stringify(student.skills || []) !== JSON.stringify(KEEP.studentSkills)) studentSet.skills = KEEP.studentSkills;
      if (student.college_name !== newCollegeName) studentSet.college_name = newCollegeName;
      if (Object.keys(studentSet).length > 0) {
        plan.updates.push({ collection: "students", _id: String(student._id), set: studentSet });
        await students.updateOne({ _id: student._id }, { $set: studentSet });
      }

      // College + cascade (college_name is a join key). The bulk updates run
      // unconditionally (not only when the college doc itself changed) so a
      // crashed earlier run or pre-existing divergence can never leave
      // stragglers behind; they are no-ops when everything already matches.
      if (college.college_name !== newCollegeName) {
        plan.updates.push({ collection: "colleges", _id: String(college._id), set: { college_name: newCollegeName } });
        await colleges.updateOne({ _id: college._id }, { $set: { college_name: newCollegeName } });
      } else {
        plan.warnings.push("college doc already canonical; cascade still swept for stragglers");
      }
      const linked = oldCollegeName !== newCollegeName ? await students.countDocuments({ college_name: oldCollegeName }) : 0;
      plan.updates.push({ collection: "students", filter: { college_name: oldCollegeName }, set: { college_name: newCollegeName }, matched: linked });
      if (linked > 0) await students.updateMany({ college_name: oldCollegeName }, { $set: { college_name: newCollegeName } });
      const linkedProjects = oldCollegeName !== newCollegeName ? await projects.countDocuments({ College: oldCollegeName }) : 0;
      plan.updates.push({ collection: "projects", filter: { College: oldCollegeName }, set: { College: newCollegeName }, matched: linkedProjects });
      if (linkedProjects > 0) await projects.updateMany({ College: oldCollegeName }, { $set: { College: newCollegeName } });

      // Recruiter display fields (bookmarks untouched).
      const recruiterSet = {};
      if (recruiter.hr_name !== KEEP.recruiterName) recruiterSet.hr_name = KEEP.recruiterName;
      if (recruiter.company_name !== KEEP.recruiterCompany) recruiterSet.company_name = KEEP.recruiterCompany;
      if (Object.keys(recruiterSet).length > 0) {
        plan.updates.push({ collection: "head_recruiters", _id: String(recruiter._id), set: recruiterSet });
        await recruiters.updateOne({ _id: recruiter._id }, { $set: recruiterSet });
      }

      // Rewrites + keeper.
      for (const m of rewriteMatches) {
        plan.updates.push({ collection: "projects", _id: String(m.doc._id), set: m.set, title: m.title });
        await projects.updateOne({ _id: m.doc._id }, { $set: m.set });
      }
      if (solarKeeper) {
        plan.updates.push({ collection: "projects", _id: String(solarKeeper._id), set: SOLAR_REWRITE, title: `${solarKeeper.Project_Name} -> ${SOLAR_REWRITE.Project_Name} (keeper, Likes=${solarKeeper.Likes || 0})` });
        await projects.updateOne({ _id: solarKeeper._id }, { $set: SOLAR_REWRITE });
      }

      // Deletions + scoped prune.
      for (const d of deleteDocs) plan.deletes.push({ collection: "projects", _id: String(d._id), title: d.Project_Name });
      if (deleteIds.length > 0) {
        await projects.deleteMany({ _id: { $in: deleteIds } });
        const pruneScope = { college_name: { $in: demoCollegeNames } };
        const prunedProjects = await students.updateMany(pruneScope, { $pull: { projects: { $in: deleteIds } } });
        const prunedLikes = await students.updateMany(pruneScope, { $pull: { likes: { $in: deleteIds } } });
        plan.pruned = { studentsProjects: prunedProjects.modifiedCount, studentsLikes: prunedLikes.modifiedCount };
      }

      // Cover fixes.
      for (const p of coverFixes) {
        plan.updates.push({ collection: "projects", _id: String(p._id), set: { photo: coverOverride }, note: `dangling cover ${String(p.photo)} -> ${coverOverride ? "override" : "null (initials fallback)"}` });
        await projects.updateOne({ _id: p._id }, { $set: { photo: coverOverride } });
      }

      // Team-name copies.
      if (stunameTargets.length > 0) {
        plan.updates.push({ collection: "projects", filter: { College: { $in: demoCollegeNames }, "Students.stuname": oldStudentName }, note: `stuname '${oldStudentName}' -> '${KEEP.studentName}'`, matched: stunameTargets.length });
        await projects.updateMany(
          { College: { $in: demoCollegeNames }, "Students.stuname": oldStudentName },
          { $set: { "Students.$[el].stuname": KEEP.studentName } },
          { arrayFilters: [{ "el.stuname": oldStudentName }] }
        );
      }
    } else {
      // Dry run: record everything that would change, change nothing.
      const studentSet = {};
      if (student.student_name !== KEEP.studentName) studentSet.student_name = KEEP.studentName;
      if (student.Description !== KEEP.studentDescription) studentSet.Description = KEEP.studentDescription;
      if (JSON.stringify(student.skills || []) !== JSON.stringify(KEEP.studentSkills)) studentSet.skills = KEEP.studentSkills;
      if (student.college_name !== newCollegeName) studentSet.college_name = newCollegeName;
      if (Object.keys(studentSet).length > 0) plan.updates.push({ collection: "students", _id: String(student._id), set: studentSet });
      if (college.college_name !== newCollegeName) {
        plan.updates.push({ collection: "colleges", _id: String(college._id), set: { college_name: newCollegeName } });
        plan.updates.push({ collection: "students", filter: { college_name: oldCollegeName }, set: { college_name: newCollegeName } });
        plan.updates.push({ collection: "projects", filter: { College: oldCollegeName }, set: { College: newCollegeName } });
      }
      const recruiterSet = {};
      if (recruiter.hr_name !== KEEP.recruiterName) recruiterSet.hr_name = KEEP.recruiterName;
      if (recruiter.company_name !== KEEP.recruiterCompany) recruiterSet.company_name = KEEP.recruiterCompany;
      if (Object.keys(recruiterSet).length > 0) plan.updates.push({ collection: "head_recruiters", _id: String(recruiter._id), set: recruiterSet });
      for (const m of rewriteMatches) plan.updates.push({ collection: "projects", _id: String(m.doc._id), set: m.set, title: m.title });
      if (solarKeeper) plan.updates.push({ collection: "projects", _id: String(solarKeeper._id), set: SOLAR_REWRITE, title: `${solarKeeper.Project_Name} -> ${SOLAR_REWRITE.Project_Name} (keeper, Likes=${solarKeeper.Likes || 0})` });
      for (const d of deleteDocs) plan.deletes.push({ collection: "projects", _id: String(d._id), title: d.Project_Name });
      if (deleteIds.length > 0) plan.pruned = { studentsProjects: "would-prune", studentsLikes: "would-prune", scopedTo: { college_name: { $in: demoCollegeNames } } };
      for (const p of coverFixes) plan.updates.push({ collection: "projects", _id: String(p._id), set: { photo: coverOverride || null }, note: `dangling cover ${String(p.photo)} -> ${coverOverride ? "override" : "null (initials fallback)"}` });
      if (stunameTargets.length > 0) plan.updates.push({ collection: "projects", filter: { College: { $in: demoCollegeNames }, "Students.stuname": oldStudentName }, note: `stuname '${oldStudentName}' -> '${KEEP.studentName}'` });
    }

    // ---------- VERIFY (read-only in both modes) ----------
    const v = {};
    const stuNow = await students.findOne({ email_address: KEEP.studentEmail });
    v.studentName = stuNow?.student_name;
    v.studentDescription = stuNow?.Description;
    v.studentSkills = stuNow?.skills;
    v.studentEmailUnchanged = !!stuNow;
    v.studentCollege = stuNow?.college_name;
    const collegeNow = await colleges.findOne({ email_address: KEEP.collegeEmail });
    v.collegeName = collegeNow?.college_name;
    const recruiterNow = await recruiters.findOne({ email_address: KEEP.recruiterEmail });
    v.recruiterName = recruiterNow?.hr_name;
    v.recruiterCompany = recruiterNow?.company_name;
    v.recruiterBookmarksKept = (recruiterNow?.bookmarks || []).map(String);
    v.counts = {
      students: await students.countDocuments(),
      colleges: await colleges.countDocuments(),
      recruiters: await recruiters.countDocuments(),
      projects: await projects.countDocuments(),
    };
    const kmit2024 = await projects.countDocuments({
      College: newCollegeName,
      Date: { $gte: new Date("2024-01-01T00:00:00.000Z"), $lt: new Date("2025-01-01T00:00:00.000Z") },
    });
    v.kmit2024Count = kmit2024;
    v.kmitTotal = await projects.countDocuments({ College: newCollegeName });
    // Independent agreement check: recount 2024 in JS from fetched dates.
    const kmitDates = (await projects.find({ College: newCollegeName }).project({ Date: 1, Project_Name: 1 }).toArray())
      .map((p) => ({ title: p.Project_Name, d: p.Date instanceof Date ? p.Date : new Date(p.Date) }));
    v.kmit2024CountJs = kmitDates.filter(({ d }) => !Number.isNaN(d.getTime()) && d.getUTCFullYear() === 2024).length;
    // Every project this run rewrote or kept must exist with its exact
    // {title, date}. Gated on what the run actually matched (rewrites +
    // keeper-if-found): docs the script never touches are reported, never
    // asserted, so unknown pre-existing projects cannot false-fail the gate.
    const expectedDocs = [
      ...rewriteMatches.map((m) => ({ title: m.set.Project_Name, iso: m.set.Date.toISOString() })),
      ...(solarKeeper ? [{ title: SOLAR_REWRITE.Project_Name, iso: SOLAR_REWRITE.Date.toISOString() }] : []),
    ];
    v.expectedPresent = [];
    v.expectedMissing = [];
    for (const e of expectedDocs) {
      const found = await projects.countDocuments({ College: newCollegeName, Project_Name: e.title, Date: new Date(e.iso) });
      (found > 0 ? v.expectedPresent : v.expectedMissing).push(`${e.title} @ ${e.iso.slice(0, 10)}`);
    }
    // Date window: expected docs must be inside 2024-2025 (catches seed typos);
    // anything else in the demo college is out of this run's scope and only
    // reported for a human to judge.
    const expectedTitles = new Set(expectedDocs.map((e) => e.title));
    const outOfRange = (await projects.find({ College: newCollegeName }).project({ Project_Name: 1, Date: 1 }).toArray())
      .filter((p) => { const y = p.Date instanceof Date ? p.Date.getUTCFullYear() : new Date(p.Date).getUTCFullYear(); return !(y === 2024 || y === 2025); })
      .map((p) => String(p.Project_Name));
    v.kmitOutOfRangeDates = outOfRange.filter((t) => expectedTitles.has(t));
    const outOfRangeOther = outOfRange.filter((t) => !expectedTitles.has(t));
    if (outOfRangeOther.length > 0) plan.warnings.push(`untouched demo-college docs outside 2024-2025 (left as-is): ${outOfRangeOther.join(", ")}`);
    const withPhoto = await projects.find({ College: newCollegeName, photo: { $ne: null } }).project({ photo: 1 }).toArray();
    let dangling = 0;
    for (const p of withPhoto) {
      let fid = null;
      try { fid = p.photo instanceof ObjectId ? p.photo : new ObjectId(String(p.photo)); } catch { fid = null; }
      if (!fid || !(await files.findOne({ _id: fid }))) dangling++;
    }
    v.kmitDanglingCovers = dangling;
    v.kmitStubRemaining = await projects.countDocuments({ College: newCollegeName, Description: STUB_DESCRIPTION });
    // Dangling refs: refs to deleted ids must be gone GLOBALLY (the prune is
    // demo-scoped and the pre-run abort already ruled out outsiders, so any
    // remainder anywhere is this run's bug). Other missing ids inside the
    // demo college are pre-existing and out of scope: warn, don't fail.
    const deleteIdSet = new Set(deleteIds.map(String));
    const allProjectIds = new Set((await projects.find({}).project({ _id: 1 }).toArray()).map((p) => String(p._id)));
    const danglingRefs = [];
    const otherMissingRefs = [];
    for (const s of await students.find({}).project({ email_address: 1, college_name: 1, projects: 1, likes: 1 }).toArray()) {
      const inScope = demoCollegeNames.includes(s.college_name);
      for (const key of ["projects", "likes"]) {
        for (const id of s[key] || []) {
          if (!id || allProjectIds.has(String(id))) continue;
          if (deleteIdSet.has(String(id))) danglingRefs.push(`${s.email_address}.${key}:${String(id)}`);
          else if (inScope) otherMissingRefs.push(`${s.email_address}.${key}:${String(id)}`);
        }
      }
    }
    v.danglingRefs = danglingRefs;
    if (otherMissingRefs.length > 0) plan.warnings.push(`pre-existing dangling refs left untouched (out of scope): ${otherMissingRefs.join(", ")}`);
    plan.verify = { ...plan.verify, ...v };

    const failures = [];
    if (v.studentName !== KEEP.studentName) failures.push(`student name is ${JSON.stringify(v.studentName)}`);
    if (v.studentDescription !== KEEP.studentDescription) failures.push("student description not updated");
    if (JSON.stringify(v.studentSkills || []) !== JSON.stringify(KEEP.studentSkills)) failures.push(`student skills are ${JSON.stringify(v.studentSkills)}`);
    if (!v.studentEmailUnchanged) failures.push("student email doc missing");
    if (v.studentCollege !== newCollegeName) failures.push(`student college link is ${JSON.stringify(v.studentCollege)}`);
    if (v.collegeName !== newCollegeName) failures.push(`college name is ${JSON.stringify(v.collegeName)}`);
    if (v.recruiterName !== KEEP.recruiterName) failures.push(`recruiter name is ${JSON.stringify(v.recruiterName)}`);
    if (v.recruiterCompany !== KEEP.recruiterCompany) failures.push(`recruiter company is ${JSON.stringify(v.recruiterCompany)}`);
    if (JSON.stringify(v.recruiterBookmarksKept) !== bookmarksBefore) failures.push("recruiter bookmarks changed");
    if (v.counts.students !== countsBefore.students || v.counts.colleges !== countsBefore.colleges || v.counts.recruiters !== countsBefore.recruiters) {
      failures.push(`account counts changed: ${JSON.stringify({ before: countsBefore, after: v.counts })}`);
    }
    const expectedProjects = countsBefore.projects - deleteIds.length;
    if (v.counts.projects !== expectedProjects) failures.push(`projects count ${v.counts.projects}, expected ${expectedProjects} (deleted ${deleteIds.length})`);
    if (v.kmit2024Count !== v.kmit2024CountJs) failures.push(`2024 count disagreement: query=${v.kmit2024Count} js=${v.kmit2024CountJs}`);
    if (v.expectedMissing.length > 0) failures.push(`expected projects missing: ${v.expectedMissing.join("; ")}`);
    if (v.kmitOutOfRangeDates.length > 0) failures.push(`demo-college projects dated outside 2024-2025: ${v.kmitOutOfRangeDates.join(", ")}`);
    if (v.kmitDanglingCovers !== 0) failures.push(`${v.kmitDanglingCovers} demo-college projects still reference missing covers`);
    if (v.kmitStubRemaining !== 0) failures.push(`${v.kmitStubRemaining} Schedio stub docs remain`);
    if (v.danglingRefs.length > 0) failures.push(`dangling project refs remain: ${v.danglingRefs.join(", ")}`);
    plan.verifyFailures = failures;
    plan.bookmarksBefore = JSON.parse(bookmarksBefore);

    // plan.json lands after verify so the audited artifact reflects the
    // final state (applied or dry-run intent), not just the pre-run plan.
    // In dry-run mode nothing is written to disk.
    if (!dryRun && backupDir) {
      fs.writeFileSync(path.join(backupDir, "plan.json"), JSON.stringify({ dryRun, ...plan, backupDir }, null, 2));
    }

    console.log(JSON.stringify({ dryRun, ...plan }, null, 2));
    if (!dryRun && failures.length > 0) {
      console.error(`VERIFICATION FAILED: ${failures.join("; ")} (changes were applied; restore with: MONGODB_URL=<uri> node backend/scripts/reseed-demo.js --restore ${backupDir})`);
      process.exitCode = 1;
    }
    if (dryRun && failures.length > 0) {
      console.error(`Dry-run gaps (would be closed by --apply): ${failures.join("; ")}`);
    }
    if (dryRun && failures.length === 0) {
      console.error("Dry run: no gaps detected; --apply would be a no-op.");
    }
  } finally {
    await client.close();
  }
}

main().catch((err) => {
  console.error(`FAILED: ${err.message}`);
  process.exit(1);
});
