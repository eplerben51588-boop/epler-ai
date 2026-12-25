import { describe, expect, it } from "vitest";
import { createPaperPortfolio } from "./paper-trading";
describe("paper trading validation",()=>{
 it("rejects malformed portfolio inputs",async()=>{const fake={} as never; expect(await createPaperPortfolio(fake,"owner",{})).toMatchObject({ok:false}); expect(await createPaperPortfolio(fake,"owner",{label:"test",virtualCash:1})).toMatchObject({ok:false});});
});
