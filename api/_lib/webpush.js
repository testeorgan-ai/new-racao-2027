// ============================================================================
// WEB PUSH NATIVO (RFC 8291 aes128gcm + RFC 8292 VAPID ES256 JWT)
// ============================================================================
// Implementação 100% nativa usando apenas Node.js `crypto` e `fetch` (zero npm).
// Requer apenas VAPID_PUBLIC_KEY e VAPID_PRIVATE_KEY nas env vars da Vercel.
// ============================================================================
const crypto = require("crypto");

function cleanEnv(val) {
  return String(val || "")
    .trim()
    .replace(/^["']|["']$/g, "");
}

function base64UrlEncode(buf) {
  return Buffer.from(buf)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function base64UrlDecode(str) {
  const clean = String(str || "").trim().replace(/-/g, "+").replace(/_/g, "/");
  const pad = clean.length % 4 ? "=".repeat(4 - (clean.length % 4)) : "";
  return Buffer.from(clean + pad, "base64");
}

function getVapidConfig() {
  const publicKey = cleanEnv(process.env.VAPID_PUBLIC_KEY);
  const privateKey = cleanEnv(process.env.VAPID_PRIVATE_KEY);
  const subject = cleanEnv(process.env.VAPID_SUBJECT) || "mailto:suporte@petdelivery.com.br";
  return { publicKey, privateKey, subject };
}

function isWebPushConfigured() {
  const { publicKey, privateKey } = getVapidConfig();
  try {
    return (
      base64UrlDecode(publicKey).length === 65 &&
      base64UrlDecode(privateKey).length === 32
    );
  } catch (_) {
    return false;
  }
}

function getVapidPublicKey() {
  return getVapidConfig().publicKey;
}

function buildVapidJwt(endpointUrl, publicKeyB64, privateKeyB64, subject) {
  const parsed = new URL(endpointUrl);
  const audience = `${parsed.protocol}//${parsed.host}`;
  const pubRaw = base64UrlDecode(publicKeyB64);
  if (pubRaw.length !== 65 || pubRaw[0] !== 0x04) {
    throw new Error("VAPID_PUBLIC_KEY inválida (esperado ponto P-256 não comprimido de 65 bytes).");
  }

  const jwk = {
    kty: "EC",
    crv: "P-256",
    x: base64UrlEncode(pubRaw.subarray(1, 33)),
    y: base64UrlEncode(pubRaw.subarray(33, 65)),
    d: base64UrlEncode(base64UrlDecode(privateKeyB64))
  };

  const privateKeyObj = crypto.createPrivateKey({ key: jwk, format: "jwk" });
  const headerB64 = base64UrlEncode(Buffer.from(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const exp = Math.floor(Date.now() / 1000) + 12 * 3600;
  const payloadB64 = base64UrlEncode(
    Buffer.from(JSON.stringify({ aud: audience, exp, sub: subject }))
  );

  const signingInput = `${headerB64}.${payloadB64}`;
  const signer = crypto.createSign("SHA256");
  signer.update(signingInput);
  signer.end();
  const signature = signer.sign({ key: privateKeyObj, dsaEncoding: "ieee-p1363" });

  return `${signingInput}.${base64UrlEncode(signature)}`;
}

/**
 * Criptografa payload JSON usando RFC 8291 (aes128gcm) para Web Push.
 */
function encryptWebPushPayload({ payloadText, p256dh, auth }) {
  const uaPublic = base64UrlDecode(p256dh);
  const authSecret = base64UrlDecode(auth);

  if (uaPublic.length !== 65 || uaPublic[0] !== 0x04) {
    throw new Error("Chave p256dh da inscrição Web Push inválida.");
  }
  if (authSecret.length !== 16) {
    throw new Error("Segredo auth da inscrição Web Push inválido.");
  }

  const ecdh = crypto.createECDH("prime256v1");
  const asPublic = ecdh.generateKeys();
  const sharedSecret = ecdh.computeSecret(uaPublic);
  const salt = crypto.randomBytes(16);

  const ikmInfo = Buffer.concat([Buffer.from("WebPush: info\0", "utf8"), uaPublic, asPublic]);
  const prkKey = Buffer.from(
    crypto.hkdfSync("sha256", sharedSecret, authSecret, ikmInfo, 32)
  );

  const cek = Buffer.from(
    crypto.hkdfSync("sha256", prkKey, salt, Buffer.from("Content-Encoding: aes128gcm\0", "utf8"), 16)
  );
  const nonce = Buffer.from(
    crypto.hkdfSync("sha256", prkKey, salt, Buffer.from("Content-Encoding: nonce\0", "utf8"), 12)
  );

  const paddedPlaintext = Buffer.concat([
    Buffer.from(String(payloadText || "{}"), "utf8"),
    Buffer.from([0x02])
  ]);

  const cipher = crypto.createCipheriv("aes-128-gcm", cek, nonce);
  const encrypted = Buffer.concat([cipher.update(paddedPlaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();

  const recordSizeBuf = Buffer.alloc(4);
  recordSizeBuf.writeUInt32BE(4096, 0);
  const idLenBuf = Buffer.from([asPublic.length]);

  const header = Buffer.concat([salt, recordSizeBuf, idLenBuf, asPublic]);
  return Buffer.concat([header, encrypted, authTag]);
}

async function sendWebPushNotification(subscription, payloadObj) {
  const { publicKey, privateKey, subject } = getVapidConfig();
  if (!isWebPushConfigured()) {
    return { sent: false, reason: "vapid_unconfigured" };
  }

  const endpoint = String(subscription?.endpoint || "").trim();
  if (!/^https:\/\//i.test(endpoint)) {
    return { sent: false, reason: "invalid_endpoint" };
  }

  const payloadText = JSON.stringify(payloadObj || {});
  const encryptedBody = encryptWebPushPayload({
    payloadText,
    p256dh: subscription.p256dh,
    auth: subscription.auth
  });

  const jwt = buildVapidJwt(endpoint, publicKey, privateKey, subject);

  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      TTL: "86400",
      Urgency: "normal",
      "Content-Encoding": "aes128gcm",
      "Content-Type": "application/octet-stream",
      Authorization: `vapid t=${jwt}, k=${publicKey}`
    },
    body: encryptedBody
  });

  return {
    sent: res.ok,
    status: res.status,
    expired: res.status === 404 || res.status === 410
  };
}

module.exports = {
  isWebPushConfigured,
  getVapidPublicKey,
  encryptWebPushPayload,
  sendWebPushNotification
};
