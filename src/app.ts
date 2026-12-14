import express, {Application, Request, Response} from "express";
import cookieParser from "cookie-parser";
import {AppError} from "./util/app-error";
import {errorHandler} from "./middleware/error-handler";
import authRoute from "./route/auth-route";
import "dotenv/config";

const app: Application = express();

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
app.use("/api/v1/auth", authRoute);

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