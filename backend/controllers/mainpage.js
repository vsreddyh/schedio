const mongoose = require("mongoose");
require("dotenv").config();
const natural = require("natural");
const {
  college,
  projects,
  Student,
  url,
  recruiter,
  skills,
} = require("../settings/env.js");
const { ObjectId } = require("mongodb");
const { createRateLimiter } = require("../rateLimit.js");
// Per-user rate limits for social write endpoints (issue #152). Creates and
// deletes get separate buckets so corrective actions (unlike, unbookmark,
// delete own comment) are never starved by the action that preceded them.
// Buckets are per account, keyed by normalized email; exceeding the cap
// returns 429 with Retry-After. A rate-store outage fails closed (503) even
// though the main collections may be healthy — that is the intended
// tradeoff for keeping a single global view of abuse, and these caps sit far
// above legitimate use (tens of actions per minute).
const writeLimiter = createRateLimiter({
  getDb: () => (mongoose.connection && mongoose.connection.db) || null,
});
const COMMENT_RATE_LIMIT = { max: 20, windowMs: 60 * 1000 };
const LIKE_RATE_LIMIT = { max: 30, windowMs: 60 * 1000 };
const BOOKMARK_RATE_LIMIT = { max: 30, windowMs: 60 * 1000 };
// Bucket key for per-user limits. Lower-cased/trimmed so case variants of
// the same address share one budget (DB lookups themselves stay exact).
const rateLimitKey = (prefix, mail) => `${prefix}:${String(mail || "").trim().toLowerCase()}`;
const conn = mongoose.createConnection(url);
let gfs;
conn.once("open", () => {
  // Init stream
  gfs = new mongoose.mongo.GridFSBucket(conn.db, {
    bucketName: "fs",
  });
});
conn.on("error", (err) => {
  console.error("GridFS connection error:", err.message);
});

// Escape user input before embedding it in a RegExp.
const escapeRegExp = (s) =>
  String(s ?? "").replace(/[!@%^*()_\-=\[\]{}|;':",.<>\/?~`+&#+]/g, "\\$&");

// Strip MongoDB $text search operators from user input (", -, etc.).
const sanitizeTextSearch = (s) =>
  String(s ?? "").replace(/["\-+|()\\]/g, " ").replace(/\s+/g, " ").trim();

// Guard for GridFS endpoints: 503 while the connection is still opening.
const requireGfs = (res) => {
  if (!gfs) {
    res.status(503).json({ error: "Storage not ready, try again shortly" });
    return false;
  }
  return true;
};

// Inactivity budget for a GridFS download: a wedged stream never errors, so
// without this the response (and any <img> loading it) hangs forever instead
// of failing over to the client's placeholder (#182). Fires only when the
// socket goes quiet — a steadily streaming large file keeps flowing.
const GRIDFS_DOWNLOAD_TIMEOUT_MS = 30000;

// Pipe a GridFS file to the response with a stall guard. Missing files 404
// (clients fall back via onError); stalled streams are destroyed and report
// 504 if headers are unsent, or end a truncated response if bytes already
// flowed — either way the caller fails over instead of hanging (#182).
// Client aborts (res close) destroy the cursor promptly instead of holding
// the GridFS cursor and serverless slot until the timer fires.
const pipeGridFsDownload = (req, res, fileId) => {
  const stream = gfs.openDownloadStream(fileId);
  let settled = false;
  const cleanup = () => {
    if (settled) return;
    settled = true;
    try {
      res.setTimeout(0);
    } catch {
      // Socket already gone; nothing to reset.
    }
  };
  const abortStream = () => {
    cleanup();
    try {
      stream.destroy();
    } catch {
      // Already closed; nothing to tear down.
    }
  };
  try {
    res.setTimeout(GRIDFS_DOWNLOAD_TIMEOUT_MS, () => {
      if (settled) return;
      abortStream();
      if (!res.headersSent) {
        res.status(504).json({ error: "Image timed out, try again shortly" });
      } else {
        // Partial bytes already flushed: end the truncated response so the
        // client decodes a failure (and falls back) instead of waiting on a
        // dead stream.
        try {
          res.end();
        } catch {
          // Client already gone.
        }
      }
    });
  } catch {
    // setTimeout unsupported on this transport; stream errors still 404.
  }
  stream.on("error", () => {
    if (!res.headersSent) {
      cleanup();
      res.status(404).json({ error: "File not found" });
    } else {
      // Died mid-stream after headers: end truncated output (see above).
      abortStream();
      try {
        res.end();
      } catch {
        // Client already gone.
      }
    }
  });
  stream.on("end", cleanup);
  res.on("close", abortStream);
  stream.pipe(res);
};

// Field allowlists for user documents sent to clients (issue #148).
// Passwords are excluded at the schema level; these lists additionally keep
// every user endpoint to exactly the fields its UI consumes, so future
// schema additions do not silently start leaking. Email stays included
// wherever the UI displays it (hiring contact flow) — masking it is a
// separate product decision.
const STUDENT_CARD_FIELDS =
  "_id photo student_name email_address college_name skills projects";
const STUDENT_DETAIL_FIELDS =
  "_id photo student_name email_address college_name field_name Domains skills Description projects";
const STUDENT_OWN_FIELDS = `${STUDENT_DETAIL_FIELDS} likes`;
const HR_OWN_FIELDS = "_id hr_name photo email_address company_name bookmarks";
const COLLEGE_FIELDS = "_id college_name email_address";

//suggest college names
const getdata = async (req, res) => {
  try {
    const raw = req.query.term || "";
    if (raw.trim() === "") {
      return res.json([]);
    }
    const regex = new RegExp(escapeRegExp(raw), "i");
    const colleges = await college
      .find({ college_name: regex })
      .select("college_name")
      .limit(4);
    const suggestions = colleges.map((college) => college.college_name);
    res.json(suggestions);
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch colleges" });
  }
};

//return projects for hr main
const projectlist = async (req, res) => {
  try {
    const mail = req.session.loggedInemail;
    let { category, college_name, sort_by, order, page } = req.query;
    let catquery = { Domain: category };
    let clgquery = { College: college_name };
    let sortquery = {};
    const pageNum = Math.max(parseInt(page, 10) || 1, 1);
    const u_limit = pageNum * 10;
    const l_limit = u_limit - 10;
  if (category === "Any") {
    catquery = {};
  }
  if (college_name === "Any") {
    clgquery = {};
  }
  if (order === "true") {
    order = 1;
  } else {
    order = -1;
  }
  if (sort_by === "Name") {
    sortquery = { Project_Name: order };
  } else if (sort_by === "Likes") {
    sortquery = { Likes: order };
  } else if (sort_by === "Upload Date") {
    sortquery = { Date: order };
  }
  const projlists = await projects
    .find({ $and: [clgquery, catquery] })
    .sort(sortquery);
  const a = ~~(projlists.length / 10);
  let m;
  if (projlists.length === 0) {
    m = 5;
  } else {
    m = 2;
  }
  res.json({
    list: projlists.slice(l_limit, u_limit),
    total_pages: a + 1,
    display: m,
  });
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch projects" });
  }
};

const collegeprojdisplay = async (req, res) => {
  try {
    // College-scoped endpoint: fail closed without a signed-in college
    // account (same gate as uploadDetails), avoiding an unintended query with
    // an undefined college.
    const collegeMail = req.session ? req.session.loggedInemail : undefined;
    const college = req.session ? req.session.loggedInCollege : undefined;
    if (!collegeMail || req.session.typeofuser !== 1 || !college) {
      return res.status(401).json({ error: "College sign-in required" });
    }
    const receivedData = req.body ? req.body.receivedData : undefined;
    // Require a plain options object: arrays and other non-plain values would
    // otherwise fall through to the default sort instead of failing loudly.
    const isPlainObject =
      typeof receivedData === "object" &&
      receivedData !== null &&
      (Object.getPrototypeOf(receivedData) === Object.prototype ||
        Object.getPrototypeOf(receivedData) === null);
    if (!isPlainObject) {
      return res.status(400).json({ error: "Missing display options" });
    }
    const query = { College: college };
    // Same year filter as the count/charts endpoints (#184): without it the
    // list shows every year while the hero count and charts are year-scoped.
    // Optional like its siblings: absent/invalid term keeps the historical
    // unfiltered behavior instead of failing callers that predate the filter.
    const term = typeof req.query.term === "string" ? req.query.term.trim() : "";
    if (/^\d{4}$/.test(term)) {
      const startOfYear = new Date(`${term}-01-01T00:00:00.000Z`);
      const endOfYear = new Date(`${parseInt(term, 10) + 1}-01-01T00:00:00.000Z`);
      query.Date = { $gte: startOfYear, $lt: endOfYear };
    }
    let sortField = "Date";
    let sortOrder = -1;

    if (receivedData.sort_by === "Likes") {
      sortField = "Likes";
    } else if (receivedData.sort_by === "Upload Date") {
      sortField = "Date";
    } else if (receivedData.sort_by === "Name") {
      // FiltersCollege offers Name sort; previously this silently fell back
      // to Date ordering.
      sortField = "Project_Name";
    }

    sortOrder = receivedData.order ? 1 : -1;

    const projlists = await projects
      .find(query)
      .sort({ [sortField]: sortOrder })
      .select("photo Project_Name Description Skills");

    res.json({ list: projlists, college: college });
  } catch (error) {
    console.error("Error fetching projects:", error);
    res.status(500).json({ error: "Internal Server Error" });
  }
};

//pipe image
const image = async (req, res) => {
  try {
    if (!requireGfs(res)) return;
    const id = req.params.id;
    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ error: "Invalid image id" });
    }
    const fileId = new mongoose.Types.ObjectId(id);
    pipeGridFsDownload(req, res, fileId);
  } catch (error) {
    res.status(500).json({ error: "Failed to load image" });
  }
};

const commentimage = async (req, res) => {
  try {
    if (!requireGfs(res)) return;
    if (!ObjectId.isValid(req.params.id)) {
      return res.status(400).json({ error: "Invalid id" });
    }
    const Id = new mongoose.Types.ObjectId(req.params.id);
    const stinfo = await Student.findOne({ _id: Id });
    const hrinfo = await recruiter.findOne({ _id: Id });
    const photoid = stinfo ? stinfo.photo : hrinfo ? hrinfo.photo : null;
    if (!photoid || !ObjectId.isValid(String(photoid))) {
      return res.status(404).json({ error: "Photo not found" });
    }
    const fileId = new mongoose.Types.ObjectId(String(photoid));
    pipeGridFsDownload(req, res, fileId);
  } catch (error) {
    res.status(500).json({ error: "Failed to load image" });
  }
};

const getstudata = async (req, res) => {
  try {
    const data = req.body.data;
    if (!ObjectId.isValid(data)) {
      return res.status(400).json({ error: "Invalid student id" });
    }
    const studentId = new mongoose.Types.ObjectId(data);
    const stinfo = await Student.findOne({ _id: studentId }).select(STUDENT_DETAIL_FIELDS);
    if (!stinfo) {
      return res.status(404).json({ error: "Student not found" });
    }
    res.json(stinfo);
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch student" });
  }
};
const fetchprojdata = async (req, res) => {
  try {
    const datas = req.body.data;
    const array = [];
    for (let key in datas) {
      let data = datas[key];
      if (!ObjectId.isValid(data)) continue;
      let projId = new mongoose.Types.ObjectId(data);
      let projinfo = await projects.findOne({ _id: projId });
      if (projinfo) array.push(projinfo);
    }
    res.json(array);
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch projects" });
  }
};

//add bookmark
const addbookmark = async (req, res) => {
  try {
    const mail = req.session ? req.session.loggedInemail : undefined;
    if (!mail) {
      return res.status(401).json({ error: "Sign-in required" });
    }
    const id = req.body.data;
    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ error: "Invalid id" });
    }
    if (!(await writeLimiter.enforceRateLimit(res, rateLimitKey("bookmark-add", mail), BOOKMARK_RATE_LIMIT.max, BOOKMARK_RATE_LIMIT.windowMs))) {
      return;
    }
    const oid = new mongoose.Types.ObjectId(id);
    const user = await recruiter.findOne({ email_address: mail });
    if (!user) {
      return res.status(404).json({ error: "Recruiter not found" });
    }
    const list = user.bookmarks || [];
    if (!list.some((item) => String(item) === String(oid))) {
      list.push(oid);
      user.bookmarks = list;
      await user.save();
    }
    res.json("success");
  } catch (error) {
    res.status(500).json({ error: "Failed to add bookmark" });
  }
};

//remove bookmark
const removebookmark = async (req, res) => {
  try {
    const mail = req.session ? req.session.loggedInemail : undefined;
    if (!mail) {
      return res.status(401).json({ error: "Sign-in required" });
    }
    const id = req.body.data;
    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ error: "Invalid id" });
    }
    if (!(await writeLimiter.enforceRateLimit(res, rateLimitKey("bookmark-del", mail), BOOKMARK_RATE_LIMIT.max, BOOKMARK_RATE_LIMIT.windowMs))) {
      return;
    }
    const oid = new mongoose.Types.ObjectId(id);
    const user = await recruiter.findOne({ email_address: mail });
    if (!user) {
      return res.status(404).json({ error: "Recruiter not found" });
    }
    const list = user.bookmarks || [];
    const index = list.findIndex((item) => String(item) === String(oid));
    if (index !== -1) {
      list.splice(index, 1);
      user.bookmarks = list;
      await user.save();
    }
    res.json("success");
  } catch (error) {
    res.status(500).json({ error: "Failed to remove bookmark" });
  }
};

//check bookmark
const checkbookmark = async (req, res) => {
  try {
    const mail = req.session.loggedInemail;
    const id = req.body.data;
    if (!ObjectId.isValid(id)) {
      return res.json(0);
    }
    const oid = new mongoose.Types.ObjectId(id);
    const user = await recruiter.findOne({ email_address: mail });
    if (!user) {
      return res.json(0);
    }
    const list = user.bookmarks || [];
    res.json(Number(list.some((item) => String(item) === String(oid))));
  } catch (error) {
    res.status(500).json({ error: "Failed to check bookmark" });
  }
};
const validateurl = async (req, res) => {
  let { projid } = req.query;
  try {
    const oid = new mongoose.Types.ObjectId(projid);
    const projlist = await projects.find({ _id: oid });
    const stulist = await Student.find({ _id: oid });
    if (projlist.length !== 0) {
      res.json(1);
    } else if (stulist.length !== 0) {
      res.json(2);
    } else {
      res.json(0);
    }
  } catch (error) {
    res.json(0);
  }
};

//return projects by search
const tokenizer = new natural.WordTokenizer();
const getSearchProjects = async (req, res) => {
  try {
    const term = (req.query.term || "").trim();
    if (term === "") {
      return res.json([]);
    }
    const safe = escapeRegExp(term);
    const tokens = tokenizer.tokenize(term) || [];
    const safeText = sanitizeTextSearch(tokens.join(" "));
    const partialSearchResults = await projects.find({
      $or: [
        { Project_Name: { $regex: safe, $options: "i" } },
        { College: { $regex: safe, $options: "i" } },
        { Description: { $regex: safe, $options: "i" } },
        { Domain: { $regex: safe, $options: "i" } },
        { Comments: { $regex: safe, $options: "i" } },
      ],
    });
    const term1 = safeText
      ? await projects.find({ $text: { $search: safeText } })
      : [];
    let combinedResults1 = [...term1];

    partialSearchResults.forEach((result) => {
      if (!combinedResults1.some((item) => item._id.equals(result._id))) {
        combinedResults1.push(result);
      }
    });

    res.json(combinedResults1);
  } catch (error) {
    res.status(500).json({ error: "Search failed" });
  }
};

//return projects by domain
const getDomainProjects = async (req, res) => {
  try {
    const term = (req.query.term || "").trim();
    if (term === "") {
      return res.json([]);
    }
    const term1 = await projects.find({ Domain: term });
    res.json(term1);
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch domain projects" });
  }
};

//return liked projects
const getlikedprojects = async (req, res) => {
  try {
    const mail = req.session.loggedInemail;
    const term1 = await Student.findOne({ email_address: mail }).select("likes");
    if (!term1) {
      return res.status(404).json({ error: "Student not found" });
    }
    const list = term1.likes || [];
    const objectidlist = list
      .filter((id) => ObjectId.isValid(String(id)))
      .map((id) => new mongoose.Types.ObjectId(String(id)));
    const listo = await projects.find({ _id: { $in: objectidlist } });
    res.json(listo);
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch liked projects" });
  }
};
//return student details
const getstudentdetails = async (req, res) => {
  try {
    const user = req.session.loggedInemail;
    const search = await Student.findOne({ email_address: user }).select(STUDENT_OWN_FIELDS);
    if (!search) {
      return res.status(404).json({ error: "Student not found" });
    }
    res.json(search);
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch student" });
  }
};

//returns projects made by specific student
const getstudentproject = async (req, res) => {
  try {
    const email = req.session.loggedInemail;
    const search = await Student.findOne({ email_address: email });
    if (!search) {
      return res.status(404).json({ error: "Student not found" });
    }
    const user = search.projects || [];
    const suggestion = await projects.find({ _id: { $in: user } });
    res.json(suggestion);
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch student projects" });
  }
};

//returns project data from id
const getprojectdata = async (req, res) => {
  try {
    const data = req.body.data;
    if (!ObjectId.isValid(data)) {
      return res.status(400).json({ error: "Invalid project id" });
    }
    const projId = new mongoose.Types.ObjectId(data);
    const projinfo = await projects.findOne({ _id: projId });
    if (!projinfo) {
      return res.status(404).json({ error: "Project not found" });
    }
    res.json(projinfo);
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch project" });
  }
};

//add comment
const addcomment = async (req, res) => {
  try {
    const { projid, commentdata } = req.body;
    const mail = req.session ? req.session.loggedInemail : undefined;
    if (!mail) {
      return res.status(401).json({ error: "Sign-in required" });
    }
    if (!ObjectId.isValid(projid) || !commentdata) {
      return res.status(400).json({ error: "Invalid comment request" });
    }
    if (!(await writeLimiter.enforceRateLimit(res, rateLimitKey("comment-add", mail), COMMENT_RATE_LIMIT.max, COMMENT_RATE_LIMIT.windowMs))) {
      return;
    }
    const date = new Date();
    const projId = new mongoose.Types.ObjectId(projid);
    const projinfo = await projects.findOne({ _id: projId });
    if (!projinfo) {
      return res.status(404).json({ error: "Project not found" });
    }
    const comments = projinfo.Comments || [];
    if (req.session.typeofuser === 0) {
      const stuinfo = await Student.findOne({ email_address: mail });
      if (!stuinfo) {
        return res.status(404).json({ error: "Student not found" });
      }
      comments.push({
        id: stuinfo._id,
        studentname: stuinfo.student_name,
        Date: date,
        comment: commentdata,
      });
    } else {
      const hrinfo = await recruiter.findOne({ email_address: mail });
      if (!hrinfo) {
        return res.status(404).json({ error: "Recruiter not found" });
      }
      comments.push({
        id: hrinfo._id,
        photoid: hrinfo.photo,
        studentname: hrinfo.hr_name,
        Date: date,
        comment: commentdata,
      });
    }
    projinfo.Comments = comments;
    await projinfo.save();
    res.json("success");
  } catch (error) {
    res.status(500).json({ error: "Failed to add comment" });
  }
};
// Resolve the account signed in to this session. Comments are authored by
// students (0) or recruiters (2); colleges (1) never comment but may moderate
// comments on their own projects. College identity is read from the database
// because password-setup sessions have typeofuser=1 without loggedInCollege.
const getSessionCommenter = async (req) => {
  const mail = req.session ? req.session.loggedInemail : undefined;
  if (!mail) return { error: "Sign-in required", status: 401 };

  if (req.session.typeofuser === 0) {
    const stuinfo = await Student.findOne({ email_address: mail });
    return stuinfo ? { id: stuinfo._id } : { error: "Student not found", status: 404 };
  }
  if (req.session.typeofuser === 2) {
    const hrinfo = await recruiter.findOne({ email_address: mail });
    return hrinfo ? { id: hrinfo._id } : { error: "Recruiter not found", status: 404 };
  }
  if (req.session.typeofuser === 1) {
    const collegeinfo = await college.findOne({ email_address: mail });
    return collegeinfo
      ? { id: collegeinfo._id, collegeName: collegeinfo.college_name }
      : { error: "College not found", status: 404 };
  }
  return { id: undefined };
};

const deletecomment = async (req, res) => {
  try {
    const { index, id } = req.body;
    // Authenticate before any DB work (the key itself needs no lookup), then
    // validate the id shape before rate-limiting so malformed requests
    // neither burn quota nor reach the user lookup.
    const mail = req.session ? req.session.loggedInemail : undefined;
    if (!mail) {
      return res.status(401).json({ error: "Sign-in required" });
    }
    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ error: "Invalid project id" });
    }
    // Validate the index shape up front (no DB needed): a missing index
    // would be coerced to 0 by splice and silently delete the first comment.
    // Only the bounds-check against comments.length stays after the fetch.
    if (typeof index !== "number" || !Number.isInteger(index)) {
      return res.status(400).json({ error: "Invalid comment index" });
    }
    if (!(await writeLimiter.enforceRateLimit(res, rateLimitKey("comment-del", mail), COMMENT_RATE_LIMIT.max, COMMENT_RATE_LIMIT.windowMs))) {
      return;
    }
    // Deletion is a destructive write: fail closed without a signed-in user.
    const commenter = await getSessionCommenter(req);
    if (commenter.error) {
      return res.status(commenter.status).json({ error: commenter.error });
    }
    const projinfo = await projects.findOne({ _id: id });
    if (!projinfo) {
      return res.status(404).json({ error: "Project not found" });
    }
    const comments = projinfo.Comments || [];
    // Bounds-check against the fetched comments (a non-integer or missing
    // index was already rejected before the rate limiter above).
    if (index < 0 || index >= comments.length) {
      return res.status(400).json({ error: "Invalid comment index" });
    }
    const commentIndex = index;

    const comment = comments[commentIndex];
    const isAuthor = commenter.id && comment && comment.id &&
      String(comment.id) === String(commenter.id);
    // The owning college may moderate comments on its own projects. Compare
    // against the database record, not session.loggedInCollege, which is unset
    // for sessions created by the password-setup flow.
    const isCollegeOwner = req.session.typeofuser === 1 &&
      commenter.collegeName &&
      projinfo.College === commenter.collegeName;
    if (!isAuthor && !isCollegeOwner) {
      return res.status(403).json({ error: "Not allowed to delete this comment" });
    }

    comments.splice(commentIndex, 1);
    projinfo.Comments = comments;
    await projinfo.save();
    res.json("success");
  } catch (error) {
    res.status(500).json({ error: "Failed to delete comment" });
  }
};

//get project by skills
const getskillproject = async (req, res) => {
  try {
    const term = (req.query.term || "").trim();
    if (term === "") {
      return res.json([]);
    }
    const regex = RegExp(escapeRegExp(term), "i");
    const result = await projects.find({ Skills: regex });
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch projects" });
  }
};

const getskillList = async (req, res) => {
  try {
    const term = req.query.term || "";
    const term1 = term.split(",").map((s) => s.trim()).filter(Boolean);
    if (term1.length === 0) {
      return res.json([]);
    }
    const result = await projects.find({ Skills: { $all: term1 } });
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch projects" });
  }
};

//random projects

const getmostlikedprj = async (req, res) => {
  try {
    const topProjects = await projects.find({}).sort({ Likes: -1 }).limit(5);
    res.json(topProjects);
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch projects" });
  }
};

//add like
const addlike = async (req, res) => {
  try {
    // Authenticate before touching the public counter: the old code saved
    // Likes += 1 first and only then discovered there was no signed-in user.
    const mail = req.session ? req.session.loggedInemail : undefined;
    if (!mail) {
      return res.status(401).json({ error: "Sign-in required" });
    }
    const id = req.body.data;
    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ error: "Invalid id" });
    }
    if (!(await writeLimiter.enforceRateLimit(res, rateLimitKey("like-add", mail), LIKE_RATE_LIMIT.max, LIKE_RATE_LIMIT.windowMs))) {
      return;
    }
    const oid = new mongoose.Types.ObjectId(id);
    const user = await Student.findOne({ email_address: mail });
    if (!user) {
      return res.status(404).json({ error: "Student not found" });
    }
    const project = await projects.findOne({ _id: oid });
    if (!project) {
      return res.status(404).json({ error: "Project not found" });
    }
    // Atomic check-and-add on the user's own document: concurrent duplicate
    // requests serialize here, so only one of them earns a counter increment.
    // Idempotent: an already-liked project succeeds without touching Likes.
    const added = await Student.updateOne(
      { email_address: mail },
      { $addToSet: { likes: oid } }
    );
    if (added.matchedCount === 0) {
      return res.status(404).json({ error: "Student not found" });
    }
    if (added.modifiedCount === 0) {
      return res.json("success");
    }
    try {
      const counter = await projects.updateOne({ _id: oid }, { $inc: { Likes: 1 } });
      if (counter.matchedCount === 0) {
        // The project vanished between the findOne and the update: undo the
        // user change (otherwise the likes entry becomes an orphan that
        // removelike can never clean, since it 404s before its own $pull).
        await Student.updateOne(
          { email_address: mail },
          { $pull: { likes: oid } }
        ).catch((rollbackError) => {
          console.error("Failed to roll back like after project vanished:", rollbackError.message);
        });
        return res.status(404).json({ error: "Project not found" });
      }
    } catch (counterError) {
      // Roll the like back so a retry starts clean instead of double-counting.
      // A rollback failure is logged, not swallowed; the 500 below tells the
      // caller the like did not go through. Residual risk (accepted): a
      // process crash between the two writes leaves the likes list
      // authoritative and the denormalized counter off by one.
      await Student.updateOne(
        { email_address: mail },
        { $pull: { likes: oid } }
      ).catch((rollbackError) => {
        console.error("Failed to roll back like:", rollbackError.message);
      });
      throw counterError;
    }
    res.json("success");
  } catch (error) {
    res.status(500).json({ error: "Failed to add like" });
  }
};
const removelike = async (req, res) => {
  try {
    // Authenticate before touching the public counter (see addlike).
    const mail = req.session ? req.session.loggedInemail : undefined;
    if (!mail) {
      return res.status(401).json({ error: "Sign-in required" });
    }
    const id = req.body.data;
    if (!ObjectId.isValid(id)) {
      return res.status(400).json({ error: "Invalid id" });
    }
    if (!(await writeLimiter.enforceRateLimit(res, rateLimitKey("like-del", mail), LIKE_RATE_LIMIT.max, LIKE_RATE_LIMIT.windowMs))) {
      return;
    }
    const oid = new mongoose.Types.ObjectId(id);
    const user = await Student.findOne({ email_address: mail });
    if (!user) {
      return res.status(404).json({ error: "Student not found" });
    }
    const project = await projects.findOne({ _id: oid });
    if (!project) {
      return res.status(404).json({ error: "Project not found" });
    }
    // Atomic check-and-remove: only a recorded like earns a counter decrement.
    // Idempotent: unliking a project that was never liked leaves Likes alone.
    const removed = await Student.updateOne(
      { email_address: mail },
      { $pull: { likes: oid } }
    );
    if (removed.matchedCount === 0) {
      return res.status(404).json({ error: "Student not found" });
    }
    if (removed.modifiedCount === 0) {
      return res.json("success");
    }
    try {
      // Atomic decrement clamped at zero.
      const counter = await projects.updateOne({ _id: oid }, [
        {
          $set: {
            Likes: {
              $max: [0, { $subtract: [{ $ifNull: ["$Likes", 0] }, 1] }],
            },
          },
        },
      ]);
      if (counter.matchedCount === 0) {
        // The project vanished between the findOne and the update: undo the
        // user change so the unlike can be retried cleanly.
        await Student.updateOne(
          { email_address: mail },
          { $addToSet: { likes: oid } }
        ).catch((rollbackError) => {
          console.error("Failed to roll back unlike after project vanished:", rollbackError.message);
        });
        return res.status(404).json({ error: "Project not found" });
      }
    } catch (counterError) {
      // Roll the unlike back so a retry starts clean instead of double-counting.
      // A rollback failure is logged, not swallowed; the 500 below tells the
      // caller the unlike did not go through. Residual risk (accepted): a
      // process crash between the two writes leaves the likes list
      // authoritative and the denormalized counter off by one.
      await Student.updateOne(
        { email_address: mail },
        { $addToSet: { likes: oid } }
      ).catch((rollbackError) => {
        console.error("Failed to roll back unlike:", rollbackError.message);
      });
      throw counterError;
    }
    res.json("success");
  } catch (error) {
    res.status(500).json({ error: "Failed to remove like" });
  }
};
const checklike = async (req, res) => {
  try {
    const mail = req.session.loggedInemail;
    const id = req.body.data;
    if (!ObjectId.isValid(id)) {
      return res.json(0);
    }
    const oid = new mongoose.Types.ObjectId(id);
    const user = await Student.findOne({ email_address: mail });
    if (!user) {
      return res.json(0);
    }
    const list = user.likes || [];
    res.json(Number(list.some((item) => String(item) === String(oid))));
  } catch (error) {
    res.status(500).json({ error: "Failed to check like" });
  }
};
const getrecentprj = async (req, res) => {
  try {
    const topProjects = await projects.find({}).sort({ Date: -1 }).limit(5);
    res.json(topProjects);
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch projects" });
  }
};
const getcollegeprojects = async (req, res) => {
  try {
    const college = req.session.loggedInCollege;
    const term = req.query.term;

    const startOfYear = new Date(`${term}-01-01T00:00:00.000Z`);
    const endOfYear = new Date(`${parseInt(term) + 1}-01-01T00:00:00.000Z`);

    const projectsData = await projects.find({
      College: college,
      Date: { $gte: startOfYear, $lt: endOfYear },
    });

    const allMonths = Array.from({ length: 12 }, (_, index) => ({
      month: new Date(`${term}-${index + 1}-01`).toLocaleString("en-US", {
        month: "long",
      }),
      projectsCount: 0,
    }));

    projectsData.forEach((project) => {
      const month = project.Date.getMonth() + 1;
      allMonths[month - 1].projectsCount += 1;
    });

    res.json(allMonths);
  } catch (error) {
    console.error("Error fetching college projects:", error);
    res.status(500).json({ error: "Internal Server Error" });
  }
};

const getcollegedomainprojects = async (req, res) => {
  try {
    const college = req.session.loggedInCollege;
    const term = req.query.term;

    const startOfYear = new Date(`${term}-01-01T00:00:00.000Z`);
    const endOfYear = new Date(`${parseInt(term) + 1}-01-01T00:00:00.000Z`);

    const projectsData = await projects.find({
      College: college,
      Date: { $gte: startOfYear, $lt: endOfYear },
    });

    const domainCounts = {};

    projectsData.forEach((project) => {
      const domain = project.Domain;
      domainCounts[domain] = (domainCounts[domain] || 0) + 1;
    });

    const result = Object.entries(domainCounts).map(
      ([domain, projectsCount]) => ({
        domain,
        projectsCount,
      }),
    );

    res.json(result);
  } catch (error) {
    console.error("Error fetching college projects:", error);
    res.status(500).json({ error: "Internal Server Error" });
  }
};
const gethrdetails = async (req, res) => {
  try {
    const hr = req.session.loggedInemail;
    const info = await recruiter.findOne({ email_address: hr }).select(HR_OWN_FIELDS);
    if (!info) {
      return res.status(404).json({ error: "Recruiter not found" });
    }
    res.json(info);
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch recruiter" });
  }
};
const getCollDetails = async (req, res) => {
  try {
    const name = req.session.loggedInemail;
    const clg = await college.findOne({ email_address: name }).select(COLLEGE_FIELDS);
    if (!clg) {
      return res.status(404).json({ error: "College not found" });
    }
    res.json(clg);
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch college" });
  }
};

const getSearchProjectscollege = async (req, res) => {
  try {
    const name = req.session.loggedInCollege;
    const term = (req.query.term || "").trim();
    if (term === "") {
      return res.json([]);
    }
    const safe = escapeRegExp(term);
    const tokens = tokenizer.tokenize(term) || [];
    const safeText = sanitizeTextSearch(tokens.join(" "));
    const partialSearchResults = await projects.find({
      $or: [
        { Project_Name: { $regex: safe, $options: "i" } },

        { Description: { $regex: safe, $options: "i" } },
        { Domain: { $regex: safe, $options: "i" } },
        { Comments: { $regex: safe, $options: "i" } },
      ],
      $and: [{ College: name }],
    });
    const term1 = safeText
      ? await projects.find({
          $and: [{ $text: { $search: safeText } }, { College: name }],
        })
      : [];

    let combinedResults1 = [...term1];

    partialSearchResults.forEach((result) => {
      if (!combinedResults1.some((item) => item._id.equals(result._id))) {
        combinedResults1.push(result);
      }
    });

    res.json(combinedResults1);
  } catch (error) {
    res.status(500).json({ error: "Search failed" });
  }
};
const getNoofprojects = async (req, res) => {
  try {
    const collegeName = req.session.loggedInCollege;
    const term = req.query.term;
    const startOfYear = new Date(`${term}-01-01T00:00:00.000Z`);
    const endOfYear = new Date(`${parseInt(term, 10) + 1}-01-01T00:00:00.000Z`);
    const projectsData = await projects.find({
      College: collegeName,
      Date: { $gte: startOfYear, $lt: endOfYear },
    });
    res.json(projectsData.length);
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch project count" });
  }
};
const hrmainsearch = async (req, res) => {
  try {
    const { type, search } = req.query;
    if (!search || !type) {
      return res.json([]);
    }

    if (type === "Student Search") {
      const name = tokenizer.tokenize(search) || [];
      if (name.length === 0) {
        return res.json([]);
      }
      const safeText = sanitizeTextSearch(name.join(" "));
      if (safeText === "") {
        return res.json([]);
      }
      const regex = new RegExp(escapeRegExp(name.join("|")), "i");
    const search1 = await Student.find({ $text: { $search: safeText } }).select(STUDENT_CARD_FIELDS);

    const searchResultsRegex = await Student.find({
      $or: [
        { student_name: { $regex: regex } },
        { email_address: { $regex: regex } },
        { field_name: { $regex: regex } },
        { Description: { $regex: regex } },
      ],
    }).select(STUDENT_CARD_FIELDS);

    let combinedResults = [];

    combinedResults.push(...search1);

    searchResultsRegex.forEach((result) => {
      if (!combinedResults.some((item) => item._id.equals(result._id))) {
        combinedResults.push(result);
      }
    });

    res.json(combinedResults);
  } else if (type === "Project Search") {
    const tokens = tokenizer.tokenize(search) || [];
    const safe = escapeRegExp(search);
    const safeText = sanitizeTextSearch(tokens.join(" "));

    const partialSearchResults = await projects.find({
      $or: [
        { Project_Name: { $regex: safe, $options: "i" } },
        { College: { $regex: safe, $options: "i" } },
        { Description: { $regex: safe, $options: "i" } },
        { Domain: { $regex: safe, $options: "i" } },
        { Comments: { $regex: safe, $options: "i" } },
      ],
    });

    const term1 = safeText
      ? await projects.find({ $text: { $search: safeText } })
      : [];

    let combinedResults1 = [...term1];

    partialSearchResults.forEach((result) => {
      if (!combinedResults1.some((item) => item._id.equals(result._id))) {
        combinedResults1.push(result);
      }
    });

    res.json(combinedResults1);
  } else {
    res.json([]);
  }
  } catch (error) {
    res.status(500).json({ error: "Search failed" });
  }
};

const getbookmarks = async (req, res) => {
  try {
    const mail = req.session.loggedInemail;
    const search = await recruiter
      .findOne({ email_address: mail })
      .select("bookmarks");
    if (!search) {
      return res.status(404).json({ error: "Recruiter not found" });
    }
    const list = search.bookmarks || [];
    const array = [];
    for (const key1 of list) {
      if (!ObjectId.isValid(String(key1))) continue;
      const stuId = new mongoose.Types.ObjectId(String(key1));
      const stuinfo = await Student.findOne({ _id: stuId }).select(STUDENT_CARD_FIELDS);
      if (stuinfo) array.push(stuinfo);
    }
    res.json(array);
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch bookmarks" });
  }
};

module.exports = {
  getdata,
  projectlist,
  image,
  commentimage,
  getstudata,
  getprojectdata,
  fetchprojdata,
  addbookmark,
  removebookmark,
  checkbookmark,
  validateurl,
  getDomainProjects,
  getSearchProjects,
  getstudentdetails,
  getstudentproject,
  addcomment,
  deletecomment,
  getskillproject,
  getmostlikedprj,
  addlike,
  removelike,
  checklike,
  getskillList,
  getlikedprojects,
  getrecentprj,
  collegeprojdisplay,
  getcollegeprojects,
  getcollegedomainprojects,
  gethrdetails,
  getCollDetails,
  getSearchProjectscollege,
  getNoofprojects,
  hrmainsearch,
  getbookmarks,
};

