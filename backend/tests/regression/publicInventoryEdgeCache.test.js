import { jest } from "@jest/globals";
import fs from "node:fs";
import path from "node:path";

// The public inventory list may be cached at the edge only when it is a successful 200 with no credentials.
// The middleware is declared inline in the route file, so the test pins its contract from the source and
// executes an extracted copy for behaviour.
const src = fs.readFileSync(path.resolve("routes/carRoutes.js"), "utf8");

describe("public inventory edge cache", () => {
  const block = src.match(/const publicInventoryEdgeCache = [\s\S]*?\n};\n/)?.[0];
  const make = () => new Function(`${block}; return publicInventoryEdgeCache;`)();

  const run = (statusCode, headers = {}) => {
    const out = { "Set-Cookie": ["XSRF-TOKEN=abc"] };
    const res = { statusCode, headersSent: false, set: (k, v) => { out[k] = v; }, removeHeader: (k) => { delete out[k]; }, json: (b) => b };
    make()({ headers }, res, () => {});
    res.json({});
    run.last = out;
    return out["Cache-Control"];
  };

  test("route registers the middleware ahead of the Redis cache", () => {
    expect(block).toBeTruthy();
    const route = src.match(/router\.get\(\s*"\/",[\s\S]*?asyncHandler\(getCars\)/)?.[0] ?? "";
    expect(route.indexOf("publicInventoryEdgeCache")).toBeGreaterThan(0);
    expect(route.indexOf("publicInventoryEdgeCache")).toBeLessThan(route.indexOf("cacheVehicleSearch"));
  });
  test("anonymous 200 is edge-cacheable with stale-while-revalidate", () => {
    expect(run(200)).toMatch(/s-maxage=30.*stale-while-revalidate=300/);
  });
  test("cacheable responses carry no Set-Cookie (a CDN will not cache a response that sets one)", () => {
    run(200);
    expect(run.last["Set-Cookie"]).toBeUndefined();
  });
  test("errors and credentialed requests are never cached", () => {
    expect(run(503)).toBe("no-store");
    expect(run(500)).toBe("no-store");
    expect(run(200, { authorization: "Bearer x" })).toBe("no-store");
    run(503);
    expect(run.last["Set-Cookie"]).toBeDefined(); // non-cacheable responses keep their cookie
  });
});
