
import Redis from "ioredis";


const key = "homepage:v1";
export function db() {
  if (!process.env.VALKEY_PASSWORD || !process.env.VALKEY_HOST) throw Error("Valkey is required");
  return (globalThis.homepageDB ??= new Redis({
    host: process.env.VALKEY_HOST,
    port: Number(process.env.VALKEY_PORT || 6379),
    password: process.env.VALKEY_PASSWORD,
    connectTimeout: 3000,
    commandTimeout: 4000,
    maxRetriesPerRequest: 1,
  }));
}
export function blank() {
  return { Users: [], Groups: [], items: [], bindings: {}, version: 0 };
}
export async function read() {
  return JSON.parse(await db().get(key)) ?? blank();
}
// Compare-and-swap the small household directory and dashboard in one transaction.
// A concurrent revocation forces every re-tried edit to re-authorize.
export async function change(fn) {
  for (let attempt = 0; attempt < 10; attempt++) {
    const old = await db().get(key);
    const data = JSON.parse(old) ?? blank();
    const result = fn(data);
    if (
      await db().eval(
        "if (redis.call('get',KEYS[1]) or '') ~= ARGV[1] then return 0 end; redis.call('set',KEYS[1],ARGV[2]); return 1",
        1,
        key,
        old ?? "",
        JSON.stringify(data),
      )
    )
      return result;
  }
  throw new Failure(409, "Retry this change");
}
export class Failure extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
export function requireThat(ok, status = 400, message = "Invalid request") {
  if (!ok) throw new Failure(status, message);
}
export function access(data, sub) {
  const user = data.Users.find((u) => u.externalId === sub && u.active === true);
  requireThat(user, 403, "This account is not provisioned");
  const groups = data.Groups.filter((g) => g.members.some((m) => m.value === user.id));
  return {
    user,
    groups,
    admin: groups.some((g) => g.externalId === process.env.ADMIN_GROUP_ID && !!process.env.ADMIN_GROUP_ID),
  };
}
