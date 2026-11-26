import { customAlphabet } from "nanoid";

const alpha = customAlphabet("0123456789abcdefghijklmnopqrstuvwxyz", 8);
const secret = customAlphabet("0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ", 32);

export const newId = (prefix: "run" | "agt" | "tkt" | "art" | "msg" | "evt" | "upl" | "led" | "mem" | "upd") =>
  `${prefix}_${alpha()}`;
export const newToken = () => secret();
export const nowIso = () => new Date().toISOString();
