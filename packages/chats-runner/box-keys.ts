/**
 * Makes the key pair a deployment's boxes and API trust: `bun run box-keys`.
 * Each value is one line, the PEM in base64, for `CHATS_BOX_PRIVATE_KEY` and
 * `CHATS_BOX_PUBLIC_KEY`. A new pair ends every running box's access, so
 * make one once per environment.
 */
import { exportPKCS8, exportSPKI, generateKeyPair } from "jose";

const { privateKey, publicKey } = await generateKeyPair("ES256", {
	extractable: true,
});
const line = (pem: string) => Buffer.from(pem).toString("base64");
console.log(`CHATS_BOX_PRIVATE_KEY=${line(await exportPKCS8(privateKey))}`);
console.log(`CHATS_BOX_PUBLIC_KEY=${line(await exportSPKI(publicKey))}`);
