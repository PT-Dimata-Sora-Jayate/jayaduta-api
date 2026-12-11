export interface RegisterPayload {
    nik: string;
    full_name: string;
    kk_number: string;
    phone_number: string;
    email: string;
    username: string;
    password: string;
    confirm_password: string;
}

export const createValidRegisterPayload = (overrides: Partial<RegisterPayload> = {}): RegisterPayload => {
    return {
        nik: "5102933980000271",
        full_name: "I Wayan Sudarma",
        kk_number: "5102933980000011",
        phone_number: "082111269934",
        email: "wayansudarma@gmail.com",
        username: "wayansudarma",
        password: "password123",
        confirm_password: "password123",
        ...overrides
    };
};