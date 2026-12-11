import request from "supertest";
import app from "../../src/app";
import { createValidRegisterPayload, RegisterPayload } from "./payload-helper";

export const TEST_CITIZENS = {
    citizenA: createValidRegisterPayload({
        nik: "5102933980000271",
        full_name: "I Wayan Sudarma",
        kk_number: "5102933980000011",
        phone_number: "082111269934",
        email: "wayansudarma@gmail.com",
        username: "wayansudarma"
    }),
    citizenB: createValidRegisterPayload({
        nik: "5102933980000272",
        full_name: "Ni Luh Sari",
        kk_number: "5102933980000012",
        phone_number: "082111269935",
        email: "niluhsari@gmail.com",
        username: "niluhsari"
    })
};

export const registerCitizen = async (overrides: Partial<RegisterPayload> = {}) => {
    const payload = createValidRegisterPayload(overrides);
    return request(app).post("/api/v1/auth/register").send(payload);
};