const router = require('express').Router();
const rateLimit = require('express-rate-limit');

const {signin, signup, hrsignup, fpassword, validate_token, checkSessionEndpoint , newuser, newhr, newp, signup_college, mailpass,departments,get_departments,collegeDetails,getCollegeDetails,getCompanyDetails,companyDetails,getsignupCollege,homepage,getSkill,getteam,deletesession,getcount} = require('./controllers/login.js')
const {getdata,projectlist,image,getstudata,commentimage,getprojectdata,fetchprojdata,addbookmark,removebookmark,checkbookmark,validateurl, getSearchProjects, getDomainProjects,getstudentdetails,getstudentproject,addcomment,deletecomment,getskillproject,addlike,removelike,checklike, getskillList,getlikedprojects, getmostlikedprj,getrecentprj,collegeprojdisplay,getcollegeprojects,getcollegedomainprojects,gethrdetails,getCollDetails,getSearchProjectscollege,getNoofprojects,hrmainsearch,getbookmarks} = require('./controllers/mainpage.js')
const {details,getFile,explainCode,checkPlagarism,checkPlagiarism,getPhoto,uploadProfilePhoto,updateDescription} = require('./controllers/upload.js');
// Public landing-stats endpoint (/en/count) runs three collection scans per
// hit and is fetched on every logged-out landing view: throttle per IP so
// scrapers cannot turn it into a DB DoS (CodeQL js/missing-rate-limiting).
// Per-process memory store: best-effort abuse throttle for a cheap public
// read, not a security boundary (the enforced Mongo-backed variant lives in
// rateLimit.js and guards signin in controllers/login.js).
const countLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 120,
    standardHeaders: true,
    legacyHeaders: false,
});
// Sign-in performs credential checks against three collections: shed floods
// at the edge (CodeQL js/missing-rate-limiting). Generous per-process budget
// — the precise per-account/per-IP Mongo-backed enforcement lives in-handler
// (see signin in controllers/login.js) — so legitimate use is unaffected;
// this just rejects floods before any DB work. (trust proxy=1 in production,
// direct peer otherwise, so req.ip is safe to key on.)
const authLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 120,
    standardHeaders: true,
    legacyHeaders: false,
});
/** HTTP Reqeust */
router.post('/signin', authLimiter, signin);
router.post('/fexp', getFile);
router.post('/signup', signup);
router.post('/newuser', newuser);
router.post('/fpassword',fpassword)
router.post('/newp',newp)
router.get('/checkSessionEndpoint',checkSessionEndpoint)
router.post('/validate-token/:token',validate_token)
router.post('/signup_college',signup_college)
router.post('/mailpass',mailpass)
router.post('/departments',departments);
router.get('/departments',get_departments);
router.post('/college-details',collegeDetails)
router.get('/college-details',getCollegeDetails);
router.get('/signup_college',getsignupCollege);
router.get('/data',getdata);
router.get('/projects',projectlist)
router.get('/image/:id',image)
router.get('/commentimage/:id',commentimage)
router.post('/hrsignup', hrsignup);
router.post('/newhr', newhr);
router.post('/getstudendata',getstudata)
router.post('/getstudentdata',getstudata) // correctly spelled alias
router.post('/getprojectdata',getprojectdata)
router.post('/fetchprojdata',fetchprojdata)
router.post('/company-details',companyDetails)
router.get('/company-details',getCompanyDetails);
router.post('/removebookmark',removebookmark);
router.post('/addbookmark',addbookmark);
router.post('/checkbookmark',checkbookmark);
router.get('/validateurl',validateurl);
router.post("/main",homepage);
router.get("/getskills",getSkill);
router.get("/getteam",getteam);
router.get("/getsearchbyclick",getSearchProjects);
router.get("/getdomainbyclick",getDomainProjects);
router.post('/uploadDetails',details);
router.get("/getstudentproject",getstudentproject);
router.post("/addcomment",addcomment);
router.post("/delcomment",deletecomment);
router.post("/deletecomment",deletecomment); // correctly spelled alias
router.get("/getskillprj",getskillproject);
router.get("/getstudentdetails",getstudentdetails);
router.get("/getmostlikedprj",getmostlikedprj);
router.post("/addlike",addlike);
router.post("/removelike",removelike);
router.post("/checklike",checklike);
router.get("/getskillList", getskillList)
router.get("/getlikedprojects", getlikedprojects)
router.get("/getrecentprj",getrecentprj)
router.post("/files",getFile);
router.post("/collegeprojectsdisplay",collegeprojdisplay);
router.get("/getcollegeprojects",getcollegeprojects);
router.get("/getcolldomainprojects",getcollegedomainprojects)
router.post("/deletesession",deletesession);
router.get("/gethrdetails",gethrdetails);
router.get("/getcollegedetails",getCollDetails);
router.get("/getsearchbycollege",getSearchProjectscollege);
router.post("/explainCode",explainCode);
router.get("/count", countLimiter, getcount)
router.post("/checkPlagiarism",checkPlagiarism); // canonical spelling (checkPlagarism kept as function alias)
router.post("/getPhoto",getPhoto)
router.get("/getnoofprj",getNoofprojects);
router.get("/hrmainsearch",hrmainsearch);
router.get("/getbookmarks",getbookmarks)
router.post("/uploadProfilePhoto",uploadProfilePhoto)
router.post("/uploadDescription",updateDescription);
module.exports = router;