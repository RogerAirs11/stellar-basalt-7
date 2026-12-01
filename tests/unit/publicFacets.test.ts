import {describe,expect,it,vi} from "vitest";
import {openLocalSqlite} from "../../src/db/localSqlite";
import {readPublicFacets} from "../../src/db/publicFacets";

describe("public facet optional capability caching",()=>{
  it("remembers only missing tables, isolates databases and retries after expiry",async()=>{
    const a=openLocalSqlite(":memory:"),b=openLocalSqlite(":memory:");
    const prepare=vi.spyOn(a,"prepare"),other=vi.spyOn(b,"prepare");
    expect(await readPublicFacets(a)).toBeNull();expect(await readPublicFacets(a)).toBeNull();expect(prepare).toHaveBeenCalledTimes(1);
    expect(await readPublicFacets(b)).toBeNull();expect(other).toHaveBeenCalledTimes(1);
    const clock=vi.spyOn(Date,"now").mockReturnValue(Date.now()+300001);
    try { expect(await readPublicFacets(a)).toBeNull();expect(prepare).toHaveBeenCalledTimes(2); } finally {clock.mockRestore();}
  });
  it("does not cache an absent current payload or swallow projection/schema errors",async()=>{
    const db=openLocalSqlite(":memory:");
    await db.exec("CREATE TABLE registry_public_facet_state(id INTEGER PRIMARY KEY,epoch,revision,payload_json,audience_policy,payload_revision)");
    const prepare=vi.spyOn(db,"prepare");
    expect(await readPublicFacets(db)).toBeNull();expect(await readPublicFacets(db)).toBeNull();expect(prepare).toHaveBeenCalledTimes(2);
    await db.exec("DROP TABLE registry_public_facet_state; CREATE TABLE registry_public_facet_state(id INTEGER PRIMARY KEY)");
    await expect(readPublicFacets(db)).rejects.toThrow();
  });
});
