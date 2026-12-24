import "dotenv/config";
import express, {Application, Request, Response} from "express";
import cookieParser from "cookie-parser";
import {AppError} from "./util/app-error";
import {errorHandler} from "./middleware/error-handler";
import authRoute from "./route/auth-route";

import publicRoute from "./route/public-route";
import citizenRoute from "./route/citizen-route";
import opdukRoute from "./route/opduk-route";
import districtRoute from "./route/district-route";
import opdukExtraRoute from "./route/opduk-extra-route"; 

import villageOperatorRoute from "./route/village-operator-route";
import villageRoute from "./route/village-route";
import adminDashboardRoutes from "./route/admin-dashboard-route";
import path from "path";


const allowedOrigins = (process.env.CORS_ORIGIN ?? "http://localhost:3000")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

const isProduction = process.env.NODE_ENV === "production";
const localhostOriginPattern = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

function isAllowedOrigin(origin: string): boolean {
    if (allowedOrigins.includes(origin)) return true;
    return !isProduction && localhostOriginPattern.test(origin);
}

const app: Application = express();

app.use((req: Request, res: Response, next) => {
    const requestOrigin = req.header("origin");

    if (requestOrigin && isAllowedOrigin(requestOrigin)) {
        res.header("Access-Control-Allow-Origin", requestOrigin);
    }
    res.header("Vary", "Origin");
    res.header("Access-Control-Allow-Credentials", "true");
    res.header(
        "Access-Control-Allow-Headers",
        "Content-Type, Authorization, X-Device-Fingerprint, Accept"
    );
    res.header("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");

    if (req.method === "OPTIONS") {
        res.sendStatus(204);
        return;
    }

    next();
});

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
app.use("/api/v1/auth", authRoute);
app.use(express.urlencoded({ extended: true }));

// Static file upload
app.use(
    "/uploads",
    express.static(
        path.resolve(process.cwd(), "uploads")
    )
);


app.use("/api/v1", publicRoute);
app.use("/api/v1/admin", adminDashboardRoutes);
app.use("/api/v1/villages", villageRoute);
app.use("/api/v1/districts", districtRoute);
app.use("/api/v1/citizen", citizenRoute);
app.use("/api/v1/opduk", opdukExtraRoute);
app.use("/api/v1/opduk", opdukRoute);
app.use("/api/v1/village-operator", villageOperatorRoute);


app.get('/health', (req: Request, res: Response) => {
    res.status(200).json({
        status: 'success',
        message: "Jayaduta API is running smoothly",
        timestamp: new Date().toISOString()
    });
});

//Handle Unknown Routes (404)
app.all('/{*splat}', (req: Request, _res: Response, next) => {
    next(new AppError(`Can't find ${req.originalUrl} on this server`, 404));
});

app.use(errorHandler);

export default app;