import crypto from 'crypto';

function getAesKey(): Buffer {
    const secret = process.env.DATA_ENCRYPTION_KEY;
    if (!secret) {
        throw new Error('DATA_ENCRYPTION_KEY belum diatur di environment variable');
    }
    // Menghasilkan kunci 32 byte (AES-256) secara deterministik dari secret
    return crypto.createHash('sha256').update(secret).digest();
}

export function hashNik(nik: string): string {
    return crypto.createHash('sha256').update(nik.trim()).digest('hex');
}

export function encryptText(plainText: string): string {
    const key = getAesKey();
    const iv = crypto.randomBytes(12); // GCM standard IV 12 bytes
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);

    const encrypted = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
    const authTag = cipher.getAuthTag();

    // Format: iv:authTag:ciphertext (hex)
    return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptText(cipherText: string): string {
    const [ivHex, authTagHex, encryptedHex] = cipherText.split(":")
    if (!ivHex || !authTagHex || !encryptedHex) {
        throw new Error("Format data terenkripsi tidak valid")
    }

    const key = getAesKey()
    const iv = Buffer.from(ivHex, "hex")
    const authTag = Buffer.from(authTagHex, "hex")
    const encrypted = Buffer.from(encryptedHex, "hex")

    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv)
    decipher.setAuthTag(authTag)

    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()])
    return decrypted.toString("utf8")
}