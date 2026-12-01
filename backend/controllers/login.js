const mongoose = require('mongoose');
const express = require('express');
const path = require('path');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const app = express();
const bodyParser = require('body-parser');
const session = require('express-session');
const Mailgen = require('mailgen');
const nodemailer = require('nodemailer');
const {
    EMAIL,
    PASSWORD,
    JWT_SECRET,
    SESSION_KEY,
    Student,
    college,
    Department,
    recruiter,
    skills,
    FRONTEND_URL,
    DEFAULT_PHOTO_ID,
} = require('../settings/env.js');
require('dotenv').config();

app.use(bodyParser.json());

// Escape user input before embedding it in a RegExp (prevents 500s on
// characters like `(` and ReDoS on unindexed scans). Covers every regex
// metacharacter — notably `$` and `\`, which previously slipped through and
// broke anchored patterns (mid-pattern `$` anchors, `\b` becomes a
// word-boundary instead of a literal backslash). Shared by the autocomplete
// suggesters and the email lookup below, which had the same latent bug.
const escapeRegExp = (s) =>
    String(s ?? '').replace(/[!@%^*()_\-=\[\]{}|;':",.<>\/?~`+&#+\\$]/g, '\\$&');

// Email identity is case-insensitive (#180: users get bitten by caps from
// autofill, and mailbox providers treat addresses case-insensitively in
// practice). Normalize fresh input to lowercase, and resolve stored rows
// case-insensitively so accounts created before normalization still match.
const normalizeEmail = (value) =>
    typeof value === 'string' ? value.trim().toLowerCase() : '';

// Exact normalized match first (keeps behavior identical for normalized
// rows), falling back to an anchored case-insensitive match for legacy
// mixed-case rows. Returns an array like Model.find().
const findByEmailCaseInsensitive = async (model, email, select) => {
    const normalized = normalizeEmail(email);
    const run = (filter) => {
        const query = model.find(filter);
        return select ? query.select(select) : query;
    };
    const exact = await run({ email_address: normalized });
    if (exact.length !== 0) return exact;
    return run({
        email_address: new RegExp(`^${escapeRegExp(normalized)}$`, 'i'),
    });
};

// Base app URL used for absolute links (mailer buttons, etc.). Must be a
// full https:// origin in split deployments so CORS + email links work.
const APP_URL = FRONTEND_URL || 'https://schedio-coral.vercel.app';

// Cost factor for new bcrypt hashes. Raised from the legacy 8: cost-8
// hashes are cheap to crack once harvested, so new passwords hash slower and
// successful logins transparently upgrade old hashes (see signin below).
const BCRYPT_COST_ROUNDS = 12;

// Sign-in attempts are rate limited to blunt credential stuffing: per-account
// (targeted attacks, including from botnets) and per-IP (single-source
// floods). Buckets share the TTL-indexed collection from rateLimit.js and
// fail closed (503) when the limit cannot be enforced.
const { createRateLimiter } = require('../rateLimit.js');
const signinLimiter = createRateLimiter({
    getDb: () => (mongoose.connection && mongoose.connection.db) || null,
});
const SIGNIN_ACCOUNT_LIMIT_MAX = 10;
const SIGNIN_ACCOUNT_LIMIT_WINDOW_MS = 60 * 1000;
const SIGNIN_IP_LIMIT_MAX = 60;
const SIGNIN_IP_LIMIT_WINDOW_MS = 60 * 1000;
// Precomputed bcrypt hash (current cost, like real password hashes) used only
// to equalize timing for unknown emails: without a dummy compare, unknown
// users fail fast and registered emails stay enumerable by response time.
const UNKNOWN_USER_HASH = '$2b$12$jUSGLfJT3p.rxoN6Gh3hdeXopKsE3Y8KPXXRIJ1sfVeu2hGncDW5S';

// Verify a signup/reset JWT and return the email it was issued for.
// All password-setting endpoints must derive `mail` from here, never from
// the request body (C1: body-supplied mail allowed account takeover).
const verifySignupToken = (token) =>
    new Promise((resolve, reject) => {
        if (!token) {
            const err = new Error('Missing token');
            err.status = 401;
            return reject(err);
        }
        jwt.verify(token, JWT_SECRET, (err, decoded) => {
            if (err) {
                err.status = 401;
                return reject(err);
            }
            if (!decoded || !decoded.username) {
                const e = new Error('Invalid token');
                e.status = 401;
                return reject(e);
            }
            resolve(decoded.username);
        });
    });

// college suggestions
const getsignupCollege = async (req, res) => {
    try {
        const term1 = req.query.term || '';
        if (term1.trim() === '') {
            return res.json([]);
        }
        const regex1 = new RegExp(escapeRegExp(term1), 'i');
        const colleges = await college
            .find({ college_name: regex1 })
            .select('college_name')
            .limit(10);
        const suggestions1 = colleges.map((college) => college.college_name);
        res.json(suggestions1);
    } catch (err) {
        console.error('Error retrieving colleges:', err);
        res.status(500).json({ error: 'Error in retrieving colleges' });
    }
};

//SESSION_CHECKER
const checkSessionEndpoint = async (req, res) => {
    // Indeterminate session state (store unreachable) is a retryable 503,
    // not signed-out: callers treat non-401 responses as transient.
    if (!req.session) {
        return res.status(503).json({ error: 'Session unavailable, please retry' });
    }
    if (req.session.loggedInemail) {
        //if exists condition will be true
        res.json([
            req.session.loggedInemail,
            req.session.typeofuser,
            req.session.status,
            req.session.third,
            req.session.fourth,
        ]);
        // typeof user 0 is student
        //1 is college
        //2 is hr
        //status is 0 or 1 depending if the user completed all sign up procedure
    } else {
        // If no session null will be returned
        res.json(null);
    }
};

// college send mailer
const signup_college = async (req, res) => {
    const CollegeName = req.body.serverCollegeName;
    // Exact-match lookup: require a non-empty string so a crafted object
    // body (e.g. {"$ne": null}) cannot act as a query operator.
    if (typeof CollegeName !== 'string' || CollegeName.trim() === '') {
        return res.status(400).json({ error: 'College name required' });
    }
    try {
        // Find the document based on the provided college name
        const result = await college.findOne({ college_name: CollegeName }).select('+password');
        if (!result) {
            return res.status(404).json({ error: 'College not found' });
        }
        if (result.password !== undefined) {
            // User already has a password
            res.json({
                message: 'User already registered',
                CollegeName: 'null',
            });
        } else if (result) {
            const username = result.email_address;
            //mail has found
            const token = jwt.sign({ username }, JWT_SECRET, {
                expiresIn: '10m',
            });
            let config = {
                service: 'gmail',
                auth: {
                    user: EMAIL,
                    pass: PASSWORD,
                },
            };
            let transporter = nodemailer.createTransport(config);
            let MailGenerator = new Mailgen({
                theme: 'default',
                product: {
                    name: 'Schedio',
                    link: process.env.FRONTEND_URL || 'https://schedio-coral.vercel.app',
                },
            });
            let response = {
                body: {
                    name: CollegeName,
                    intro: 'Please click on the following link to set your password:',
                    action: {
                        instructions:
                            'Click the button below to set your password:',
                        button: {
                            color: '#22BC66',
                            text: 'Set your password',
                            link: `${APP_URL}/set-password/ne/${token}`,
                        },
                    },
                    outro: 'If you did not request to set a password, no further action is required on your part.',
                },
            };
            let mail = MailGenerator.generate(response);
            let message = {
                from: EMAIL,
                to: username,
                subject: 'Your OTP for Verification',
                html: mail,
            };
            try {
                await transporter.sendMail(message);
            } catch (mailError) {
                console.error('Failed to send mail:', mailError.message);
                return res.status(502).json({ error: 'Failed to send email' });
            }
            res.json({ message: 'Mail Sent', mail: username });
        }
    } catch (error) {
        console.error('Error retrieving data from MongoDB:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
};

//LINK-MAILER
const signup = async (req, res) => {
    // takes email from request; normalized so Abc@x.com and abc@x.com are
    // the same identity (#180) and stored lowercase going forward.
    const username = normalizeEmail(req.body && req.body.username);
    if (!username) {
        return res.status(400).json({ error: 'Email required' });
    }

    //checks if user exists already
    async function checkStudent(mail) {
        const Students = await findByEmailCaseInsensitive(Student, mail); //represents students
        const result = await findByEmailCaseInsensitive(college, mail);
        const recruiters = await findByEmailCaseInsensitive(recruiter, mail);
        if (Students.length !== 0) {
            return null; // User found
        } else if (recruiters.length !== 0) {
            return null;
        } else if (result.length !== 0) {
            return null;
        }
        return 1;
    }

    //creates signup
    async function create(req, res) {
        var email_1 = await checkStudent(username);
        if (email_1 === null) {
            res.json({ message: 'User Already Exists', username: 'null' });
        } else {
            const token = jwt.sign({ username }, JWT_SECRET, {
                expiresIn: '10m',
            }); //encodes mail with expiration time 10 min
            let config = {
                service: 'gmail', //to use gmail for sending mail
                auth: {
                    user: EMAIL, //our email
                    pass: PASSWORD, //our app-password
                },
            };
            let transporter = nodemailer.createTransport(config); // adds configuration to a variable named transporter
            let MailGenerator = new Mailgen({
                theme: 'default',
                product: {
                    name: 'Schedio', //change based on website name
                    link: process.env.FRONTEND_URL || 'https://schedio-coral.vercel.app', //add website link after hosting
                },
            });
            let response = {
                // creating mail
                body: {
                    name: 'USER',
                    intro: 'Please click on the following link to set your password:',
                    action: {
                        instructions:
                            'Click the button below to set your password:',
                        button: {
                            color: '#22BC66',
                            text: 'Set your password',
                            link: `${APP_URL}/set-password/nu/${token}`, //change link
                        },
                    },
                    outro: 'If you did not request to set a password, no further action is required on your part.',
                },
            };
            let mail = MailGenerator.generate(response); // generating mail
            let message = {
                //complete mail
                from: EMAIL,
                to: username,
                subject: 'Your OTP for Verification',
                html: mail,
            };
            try {
                await transporter.sendMail(message); //sending mail
            } catch (mailError) {
                console.error('Failed to send mail:', mailError.message);
                return res.status(502).json({ error: 'Failed to send email' });
            }
            res.json({ message: 'Mail Sent', mail: username });
        }
    }
    create(req, res).catch((err) => {
        console.error('Unhandled error in mail flow:', err && err.message);
        if (!res.headersSent) {
            res.status(500).json({ error: 'Internal server error' });
        }
    });
};

//hr LINK-MAILER
const hrsignup = async (req, res) => {
    const username = normalizeEmail(req.body && req.body.username);
    if (!username) {
        return res.status(400).json({ error: 'Email required' });
    }
    async function checkStudent(mail) {
        const Students = await findByEmailCaseInsensitive(Student, mail);
        const result = await findByEmailCaseInsensitive(college, mail);
        const recruiters = await findByEmailCaseInsensitive(recruiter, mail);
        if (Students.length !== 0) {
            return null; // User found
        } else if (recruiters.length !== 0) {
            return null;
        } else if (result.length !== 0) {
            return null;
        }
        return 1;
    }
    async function create(req, res) {
        var email_1 = await checkStudent(username);
        if (email_1 === null) {
            res.json({ message: 'User Already Exists', username: 'null' });
        } else {
            const token = jwt.sign({ username }, JWT_SECRET, {
                expiresIn: '10m',
            });
            let config = {
                service: 'gmail',
                auth: {
                    user: EMAIL,
                    pass: PASSWORD,
                },
            };
            let transporter = nodemailer.createTransport(config);
            let MailGenerator = new Mailgen({
                theme: 'default',
                product: {
                    name: 'Schedio',
                    link: process.env.FRONTEND_URL || 'https://schedio-coral.vercel.app',
                },
            });
            let response = {
                body: {
                    name: 'USER',
                    intro: 'Please click on the following link to set your password:',
                    action: {
                        instructions:
                            'Click the button below to set your password:',
                        button: {
                            color: '#22BC66',
                            text: 'Set your password',
                            link: `${APP_URL}/set-password/nh/${token}`,
                        },
                    },
                    outro: 'If you did not request to set a password, no further action is required on your part.',
                },
            };
            let mail = MailGenerator.generate(response);
            let message = {
                from: EMAIL,
                to: username,
                subject: 'Your OTP for Verification',
                html: mail,
            };
            try {
                await transporter.sendMail(message);
            } catch (mailError) {
                console.error('Failed to send mail:', mailError.message);
                return res.status(502).json({ error: 'Failed to send email' });
            }
            res.json({ message: 'Mail Sent', mail: username });
        }
    }
    create(req, res).catch((err) => {
        console.error('Unhandled error in mail flow:', err && err.message);
        if (!res.headersSent) {
            res.status(500).json({ error: 'Internal server error' });
        }
    });
};

//LOGIN
const signin = async (req, res) => {
    async function checkStudent(mail) {
        // Password hashes are select:false by default: opt in explicitly
        // (this check and signup_college's registered-check are the only
        // readers that need the hash).
        const Students = await findByEmailCaseInsensitive(Student, mail, '+password');
        const result = await findByEmailCaseInsensitive(college, mail, '+password');
        const recruiters = await findByEmailCaseInsensitive(recruiter, mail, '+password');
        if (Students.length !== 0) {
            return [Students[0].password, 0, Students[0].email_address];
        }
        if (result.length !== 0) {
            return [result[0].password, 1, result[0].email_address];
        }
        if (recruiters.length !== 0) {
            return [recruiters[0].password, 2, recruiters[0].email_address];
        }
        return 'NULL';
    }

    async function signin(req, res) {
        const { username: rawUsername, password } = req.body || {};
        // Single generic response for every authentication failure: distinct
        // messages would let anyone enumerate registered emails, and the old
        // wrong-password response echoed the account identifier back.
        if (typeof rawUsername !== 'string' || typeof password !== 'string' || !rawUsername || !password) {
            return res.status(401).json({ message: 'Invalid email or password' });
        }
        // Email identity is case-insensitive (#180): normalize before lookup
        // so caps from autofill don't cause a confusing 401.
        const username = normalizeEmail(rawUsername);
        if (!username) {
            return res.status(401).json({ message: 'Invalid email or password' });
        }
        // Rate-limit before any credential check. 429/503 responses
        // intentionally differ from 401s: they signal throttling, not
        // credential validity.
        if (!(await signinLimiter.enforceRateLimit(res, `signin-acct:${username}`, SIGNIN_ACCOUNT_LIMIT_MAX, SIGNIN_ACCOUNT_LIMIT_WINDOW_MS))) {
            return;
        }
        const clientIp = req.ip || (req.connection && req.connection.remoteAddress) || 'unknown';
        if (!(await signinLimiter.enforceRateLimit(res, `signin-ip:${clientIp}`, SIGNIN_IP_LIMIT_MAX, SIGNIN_IP_LIMIT_WINDOW_MS))) {
            return;
        }
        var userPassword = await checkStudent(username);
        if (userPassword === 'NULL') {
            // Equalize timing so unknown emails are not enumerable by response time.
            try {
                await bcrypt.compare(password, UNKNOWN_USER_HASH);
            } catch (err) {
                // Fall through to the generic 401 below.
            }
            return res.status(401).json({ message: 'Invalid email or password' });
        }
        let result = false;
        try {
            result = await bcrypt.compare(password, userPassword[0]);
        } catch (err) {
            return res.status(401).json({ message: 'Invalid email or password' });
        }
        if (!result) {
            return res.status(401).json({ message: 'Invalid email or password' });
        }
        // Canonical identity is the stored email address: the user may have
        // typed different caps (#180), and downstream lookups key off the
        // session email, so the session must carry the stored form.
        const canonicalEmail = userPassword[2] || username;
        // Transparently upgrade legacy cost-8 hashes: the plaintext is
        // available here and never again. Failures only skip the upgrade.
        try {
            if (bcrypt.getRounds(userPassword[0]) < BCRYPT_COST_ROUNDS) {
                const upgraded = await new Promise((resolve, reject) => {
                    bcrypt.hash(password, BCRYPT_COST_ROUNDS, (err, hash) =>
                        err ? reject(err) : resolve(hash)
                    );
                });
                const model =
                    userPassword[1] === 0 ? Student : userPassword[1] === 1 ? college : recruiter;
                await model.updateOne({ email_address: canonicalEmail }, { $set: { password: upgraded } });
            }
        } catch (upgradeError) {
            console.error('Password rehash failed:', upgradeError.message);
        }
        const colleges = userPassword[1] === 1 ? await college.findOne({ email_address: canonicalEmail }) : null;
        try {
            // Regenerate the session id on login (session fixation).
            await new Promise((resolve, reject) => {
                req.session.regenerate((err) => (err ? reject(err) : resolve()));
            });
        } catch (err) {
            return res.status(500).json({ message: 'Login failed. Please try again.' });
        }
        req.session.loggedInemail = canonicalEmail;
        req.session.typeofuser = userPassword[1];
        if (userPassword[1] === 1) {
            req.session.loggedInCollege = colleges ? colleges.college_name : undefined;
        }
        req.session.status = 1;
        res.json({
            message: 'Login successful',
            user: { username: canonicalEmail },
            checkstudent: userPassword[1],
        });
    }
    signin(req, res);
};

//token validation
const validate_token = function (req, res) {
    var token = req.params.token;
    jwt.verify(token, JWT_SECRET, function (err, decoded) {
        if (err) {
            if (err.name === 'TokenExpiredError') {
                res.json({ message: 'Token expired', email: 'null' });
            } else {
                res.json({ message: 'Invalid token', email: 'null' });
            }
        } else {
            res.json({ message: 'verified', email: decoded.username });
        }
    });
};

// college registration
const mailpass = async (req, res) => {
    let mail;
    try {
        mail = await verifySignupToken(req.body.token);
    } catch (err) {
        return res.status(err.status || 401).json({ message: 'Invalid token' });
    }
    const fromdb = (await findByEmailCaseInsensitive(college, mail))[0] || null;
    if (!fromdb) {
        return res.status(404).json({ error: 'College not found' });
    }
    const { password, cpassword } = req.body;
    if (password !== cpassword) {
        res.json({ message: 'Passwords are not same' });
    } else {
        bcrypt.hash(password, BCRYPT_COST_ROUNDS, async (err, hash) => {
            req.session.loggedInemail = mail;
            req.session.typeofuser = 1;
            req.session.status = 1;
            // Target the exact resolved document: the token carries the
            // stored email form, which may differ in caps from any
            // normalized input (#180).
            const result = await college.updateOne(
                { _id: fromdb._id },
                { $set: { password: hash } }
            );
            res.send({ message: 'ok', email: mail });
        });
    }
};

//NEW-USER
const newuser = async (req, res) => {
    let mail;
    try {
        mail = await verifySignupToken(req.body.token);
    } catch (err) {
        return res.status(err.status || 401).json({ message: 'Invalid token' });
    }
    const { username, password, cpassword } = req.body;
    const mails = await findByEmailCaseInsensitive(Student, mail);
    const Students = await Student.find({ student_name: username });
    const recruiters = await recruiter.find({ hr_name: username });
    if (mails.length !== 0) {
        res.json({ message: 'Mail already registered' });
    } else if (password !== cpassword) {
        res.json({ message: 'Passwords are not same' });
    } else if (Students.length !== 0) {
        res.json({ message: 'Username Taken' });
    } else if (recruiters.length !== 0) {
        res.json({ message: 'Username Taken' });
    } else {
        bcrypt.hash(password, BCRYPT_COST_ROUNDS, (err, hash) => {
            req.session.loggedInemail = mail;
            req.session.typeofuser = 0;
            req.session.status = 0;
            req.session.username = username;
            req.session.password = hash;
            res.json({ message: 'success', email: mail });
        });
    }
};

//NEW-hr
const newhr = async (req, res) => {
    let mail;
    try {
        mail = await verifySignupToken(req.body.token);
    } catch (err) {
        return res.status(err.status || 401).json({ message: 'Invalid token' });
    }
    const { username, password, cpassword } = req.body;
    const mails = await findByEmailCaseInsensitive(recruiter, mail);
    const Students = await Student.find({ student_name: username });
    const recruiters = await recruiter.find({ hr_name: username });
    if (mails.length !== 0) {
        res.json({ message: 'Mail already registered' });
    } else if (password !== cpassword) {
        res.json({ message: 'Passwords are not same' });
    } else if (Students.length !== 0) {
        res.json({ message: 'Username Taken' });
    } else if (recruiters.length !== 0) {
        res.json({ message: 'Username Taken' });
    } else {
        bcrypt.hash(password, BCRYPT_COST_ROUNDS, (err, hash) => {
            req.session.loggedInemail = mail;
            req.session.typeofuser = 2;
            req.session.status = 0;
            req.session.username = username;
            req.session.password = hash;
            res.json({ message: 'success', email: mail });
        });
    }
};

//send mail for forgot password
const fpassword = async (req, res) => {
    const username = normalizeEmail(req.body && req.body.username);
    if (!username) {
        return res.status(400).json({ error: 'Email required' });
    }
    async function checkStudent(mail) {
        // Existence check only: returns an explicit boolean (never the
        // password hash — it is select:false by default and unused here).
        const Students = await findByEmailCaseInsensitive(Student, mail);
        const result = await findByEmailCaseInsensitive(college, mail);
        const recruiters = await findByEmailCaseInsensitive(recruiter, mail);
        return Students.length !== 0 || result.length !== 0 || recruiters.length !== 0;
    }
    async function create(req, res) {
        var email_1 = await checkStudent(username);

        if (!email_1) {
            res.json({ message: 'User does not exist' });
        } else {
            const token = jwt.sign({ username }, JWT_SECRET, {
                expiresIn: '10m',
            });
            let config = {
                service: 'gmail',
                auth: {
                    user: EMAIL,
                    pass: PASSWORD,
                },
            };
            let transporter = nodemailer.createTransport(config);

            let MailGenerator = new Mailgen({
                theme: 'default',
                product: {
                    name: 'Schedio',
                    link: process.env.FRONTEND_URL || 'https://schedio-coral.vercel.app',
                },
            });
            let response = {
                body: {
                    name: 'USER',
                    intro: 'Please click on the following link to set your new password:',
                    action: {
                        instructions:
                            'Click the button below to set your new password:',
                        button: {
                            color: '#22BC66',
                            text: 'Set your new password',
                            link: `${APP_URL}/set-password/np/${token}`,
                        },
                    },
                    outro: 'If you did not request to set a new password, no further action is required on your part.',
                },
            };

            let mail = MailGenerator.generate(response);

            let message = {
                from: EMAIL,
                to: username,
                subject: 'Your OTP for Verification',
                html: mail,
            };
            try {
                await transporter.sendMail(message);
            } catch (mailError) {
                console.error('Failed to send mail:', mailError.message);
                return res.status(502).json({ error: 'Failed to send email' });
            }
            res.json({ message: 'Mail Sent' });
        }
    }
    create(req, res).catch((err) => {
        console.error('Unhandled error in mail flow:', err && err.message);
        if (!res.headersSent) {
            res.status(500).json({ error: 'Internal server error' });
        }
    });
};

//new-password
const newp = async (req, res) => {
    let mail;
    try {
        mail = await verifySignupToken(req.body.token);
    } catch (err) {
        return res.status(err.status || 401).json({ message: 'Invalid token' });
    }
    const { password, cpassword } = req.body;
    async function checkStudent(mail) {
        // Case-insensitive so reset links requested with different caps
        // still resolve legacy mixed-case rows (#180).
        const Students = await findByEmailCaseInsensitive(Student, mail);
        const result = await findByEmailCaseInsensitive(college, mail);
        const recruiters = await findByEmailCaseInsensitive(recruiter, mail);
        if (Students.length !== 0) {
            return Students[0];
        }
        if (result.length !== 0) {
            return result[0];
        }
        if (recruiters.length !== 0) {
            return recruiters[0];
        }
        return null;
    }
    if (password !== cpassword) {
        res.json({ message: 'Passwords are not same' });
    } else {
        let user = await checkStudent(mail);
        if (!user) {
            return res.json({ message: 'User does not exist' });
        }
        bcrypt.hash(password, BCRYPT_COST_ROUNDS, async (err, hash) => {
            user.password = hash;
            await user.save();
            res.json({ message: 'success' });
        });
    }
};

//department update
const departments = async (req, res) => {
    const mail = req.session.loggedInemail; // Get the email from session
    const result = req.body.department;
    req.session.third = result;
    res.json({ message: 'user saved', email: mail });
};

//department suggestions
const get_departments = async (req, res) => {
    try {
        const term = req.query.term || '';
        if (term.trim() === '') {
            return res.json([]);
        }
        const regex = new RegExp(escapeRegExp(term), 'i');
        const departments = await Department.find({ field_name: regex })
            .select('field_name')
            .limit(4);
        const suggestions = departments.map(
            (department) => department.field_name
        );
        res.json(suggestions);
    } catch (err) {
        console.error('Error retrieving departments:', err);
        res.status(500).json({ error: 'Error retrieving departments' });
    }
};

//suggest colleges
const getCollegeDetails = async (req, res) => {
    try {
        const term1 = req.query.term1 || '';
        if (term1.trim() === '') {
            return res.json([]);
        }
        const regex1 = new RegExp(escapeRegExp(term1), 'i');
        const colleges = await college
            .find({ college_name: regex1 })
            .select('college_name')
            .limit(10);
        const suggestions1 = colleges.map((college) => college.college_name);
        res.json(suggestions1);
    } catch (err) {
        console.error('Error retrieving colleges:', err);
        res.status(500).json({ error: 'Error in retrieving colleges' });
    }
};

//save collegedetails
const collegeDetails = async (req, res) => {
    const result = req.body.college;
    const check = await college.find({ college_name: result });
    if (check.length === 0) {
        res.json({ message: 'error' });
    } else {
        req.session.fourth = result;
        try {
            const student = new Student({
                student_name: req.session.username,
                email_address: req.session.loggedInemail,
                password: req.session.password,
                field_name: req.session.third,
                college_name: req.session.fourth,
                likes: [],
                photo: new mongoose.Types.ObjectId(DEFAULT_PHOTO_ID),
                Description: `Hi I am ${req.session.username} from ${req.session.fourth} ${req.session.third} department`,
            });
            await student.save();
            req.session.status = 1;
            res.json({
                message: 'user saved',
                email: req.session.loggedInemail,
            });
        } catch (err) {
            console.error('Error updating user:', err);
            res.status(500).json({ error: 'Error updating user' });
        }
    }
};

//suggest organization
const getCompanyDetails = async (req, res) => {
    try {
        const term1 = req.query.term1 || '';
        if (term1.trim() === '') {
            return res.json([]);
        }
        const regex1 = new RegExp(escapeRegExp(term1), 'i');
        const colleges = await college
            .find({ college_name: regex1, type: 'company' })
            .select('college_name')
            .limit(10);
        const suggestions1 = colleges.map((college) => college.college_name);
        res.json(suggestions1);
    } catch (err) {
        console.error('Error retrieving colleges:', err);
        res.status(500).json({ error: 'Error in retrieving colleges' });
    }
};

//save hr details
const companyDetails = async (req, res) => {
    const mail = req.session.loggedInemail; // Get the email from session
    const result = req.body.college;
    if (!mail || !result) {
        return res.status(400).json({ message: 'Missing details' });
    }
    try {
        // Verify the company exists BEFORE creating anything.
        const company = await college
            .findOne({ college_name: result })
            .select('college_name');
        if (!company) {
            return res.json({ message: 'doesnt exist' });
        }
        req.session.third = result;
        const Recruiter = new recruiter({
            hr_name: req.session.username,
            email_address: req.session.loggedInemail,
            password: req.session.password,
            company_name: req.session.third,
            photo: new mongoose.Types.ObjectId(DEFAULT_PHOTO_ID),
        });
        await Recruiter.save();
        req.session.status = 1;
        res.json({
            message: 'user saved',
            email: req.session.loggedInemail,
        });
    } catch (err) {
        console.error('Error updating user:', err);
        res.status(500).json({ error: 'Error updating user' });
    }
};

//displaying projects in home page after clicking
const homepage = async (req, res) => {
    res.json([]);
};

//suggest skills
const getSkill = async (req, res) => {
    try {
        const term1 = req.query.term ? decodeURIComponent(req.query.term) : '';
        if (term1.trim() === '') {
            res.json([]);
        } else {
            const languages = req.query.languages || '';
            const listoflanguages = languages ? languages.split(',') : [];
            const a = languages.length + 8;
            const escapedSearchString = term1.replace(
                /[!@%^*()_\-=\[\]{}|;':",.<>\/?~`+&#+]/g,
                '\\$&'
            );
            const regex1 = new RegExp(escapedSearchString, 'i');
            const Skills = await skills
                .find({ skill_name: regex1 })
                .select('skill_name')
                .limit(a)
                .sort({ skill_name: 1 });
            let suggestions2 = Skills.map((Skill) => Skill.skill_name);
            const filtered = suggestions2.filter((s) => !listoflanguages.includes(s));
            filtered.sort((a, b) => a.length - b.length);
            res.json(filtered.slice(0, 5));
            return;
        }
    } catch (err) {
        console.error('Error retrieving skills:', err);
        res.status(500).json({ error: 'Error in retrieving skills' });
    }
};

//suggest students
const getteam = async (req, res) => {
    try {
        const term1 = req.query.term ? decodeURIComponent(req.query.term) : '';
        const tims = req.query.teams;
        if (term1.trim() === '') {
            res.json([]);
        } else {
            const regex1 = new RegExp(escapeRegExp(term1), 'i');
            const teams = await Student.find({
                college_name: req.session.loggedInCollege,
                student_name: regex1,
            })
                .select('student_name')
                .limit(3);
            res.json(teams);
        }
    } catch (err) {
        console.error('Error retrieving colleges:', err);
        res.status(500).json({ error: 'Error in retrieving colleges' });
    }
};

const deletesession = async (req, res) => {
    // Fail closed when the session state is indeterminate: pretending logout
    // succeeded while the store is unreachable leaves a live session behind.
    if (!req.session) {
        return res.status(503).json({ error: 'Session unavailable, please retry' });
    }
    req.session.destroy((err) => {
        if (err) {
            return res.status(500).json({ error: 'Failed to logout' });
        }
        res.json('success');
    });
};

const getcount = async (req, res) => {
    try {
        // `college` doubles as a pre-seeded directory of institutions/companies
        // for signup autocomplete — most documents have no password yet and are
        // NOT registered. Count only documents that completed registration
        // (password set), otherwise the landing hero shows e.g. 40k+
        // "Organizations" against a handful of students/recruiters.
        const registeredFilter = {
            password: { $exists: true, $nin: [null, ''] },
        };
        const a = await Student.countDocuments(registeredFilter);
        const b = await college.countDocuments(registeredFilter);
        const c = await recruiter.countDocuments(registeredFilter);
        res.json([a, b, c]);
    } catch (error) {
        res.status(500).json({ error: 'Failed to fetch counts' });
    }
};
module.exports = {
    signin,
    checkSessionEndpoint,
    signup,
    validate_token,
    newp,
    fpassword,
    newuser,
    mailpass,
    signup_college,
    departments,
    get_departments,
    collegeDetails,
    getCollegeDetails,
    getsignupCollege,
    hrsignup,
    newhr,
    companyDetails,
    getCompanyDetails,
    homepage,
    getSkill,
    getteam,
    deletesession,
    getcount,
};
