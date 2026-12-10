const express = require("express");
const session = require("express-session");
const path = require("path");
const cors = require("cors");
const { requiredSecret, validateStartup } = require("./services/securityConfig");

validateStartup();

const app = express();
app.set("trust proxy", 1);
const port = process.env.PORT || 3001;

// ------------------
// API ROUTES
// ------------------
const artist = require("./routes/artist");
const venue = require("./routes/venue");
const city = require("./routes/city");
const gig = require("./routes/gig");
const event = require("./routes/event");
const festival = require("./routes/festival");
const edition = require("./routes/edition");
const setlist = require("./routes/setlist");
const user = require("./routes/user");
const userGig = require("./routes/userGig");
const userEvent = require("./routes/userEvent");
const seo = require("./routes/seo");
const adminTools = require("./routes/adminTools");
const submission = require("./routes/submission");

// ------------------
// ADMIN ROUTER
// ------------------
const adminRouter = require("./admin/admin");
const adminAuthRouter = require("./admin/auth");

// ------------------
// MIDDLEWARE
// ------------------
app.use(cors({ exposedHeaders: ["Retry-After"] }));
// Autenticar e limitar uploads antes de ler o corpo, que pode conter uma imagem grande.
app.use("/api/upload", require("./routes/upload"));
app.use(express.json({ limit: "5mb" }));
app.use(express.urlencoded({ extended: true, limit: "5mb" }));

// Sessões para o BackOffice
app.use(
	session({
		secret: requiredSecret("ADMIN_SESSION_SECRET"),
		resave: false,
		saveUninitialized: false,
		cookie: { maxAge: 60 * 60 * 1000, httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production" }
	})
);

// ------------------
// CONFIG EJS
// ------------------
app.set("views", path.join(__dirname, "admin/views")); // pasta dos templates EJS
app.set("view engine", "ejs");

// Static files do BackOffice
app.use("/admin/static", express.static(path.join(__dirname, "admin/public")));
app.use("/uploads/.submissions", (req, res) => res.sendStatus(404));
app.use("/uploads", express.static(path.join(__dirname, "public/uploads")));

// ------------------
// ADMIN PAGES
// ------------------
// Auth rotas SEM proteção
app.use("/admin", adminAuthRouter);

// Admin rotas COM proteção
app.use("/admin", adminRouter);

// ------------------
// API BASE
// ------------------
app.get("/", (req, res) => {
	res.json({ message: "API is running" });
});

app.use("/", seo);

// ------------------
// API ROUTES
// ------------------
app.use("/api/reportage", require("./routes/reportage"));
app.use("/api/promoter", require("./routes/promoter"));
app.use("/api/event-details", require("./routes/eventDetails"));
app.use("/api/artist", artist);
app.use("/api/venue", venue);
app.use("/api/city", city);
app.use("/api/geography", require('./routes/geography'));
app.use("/api/gig", gig);
app.use("/api/home", require("./routes/home"));
app.use("/api/event", event);
app.use("/api/festival", festival);
app.use("/api/edition", edition);
app.use("/api/setlist", setlist);
app.use("/api/user", user);
app.use("/api/notifications", require("./routes/notifications"));
app.use("/api/user-gig", userGig);
app.use("/api/user-event", userEvent);
app.use("/api/admin-tools", adminTools);
app.use("/api/submission", submission);

// ------------------
// ERROR HANDLER
// ------------------
app.use((err, req, res, next) => {
	const statusCode = err.statusCode || 500;
	console.error(err.message, err.stack);
	// Erros internos e de SQL nunca devem aparecer nas mensagens da aplicação.
	const message = statusCode >= 500 || err.sql || err.sqlMessage
		? "Ocorreu um erro inesperado. Tenta novamente mais tarde." : err.message;
	const pushCode = typeof err.pushCode === 'string' && /^PUSH_[A-Z_]+$/.test(err.pushCode) ? err.pushCode : null;
	res.status(statusCode).json({ message, ...(pushCode ? { code: pushCode } : {}) });
});

// ------------------
// START SERVER
// ------------------
app.listen(port, () => {
	console.log(`Server running at http://localhost:${port}`);
	require("./services/webPush").startWorker();
});
