import { describe, expect, it } from "vitest";
import { validateAccountProfileInput } from "./account-profiles";

describe("saved account profile validation", () => {
  it("accepts official social profile URLs", () => {
    for (const [provider,profileUrl] of [
      ["facebook","https://www.facebook.com/example"],
      ["youtube","https://youtube.com/@example"],
      ["instagram","https://www.instagram.com/example"],
      ["threads","https://www.threads.com/@example"],
      ["tiktok","https://www.tiktok.com/@example"]
    ]) expect(validateAccountProfileInput({provider,label:"My account",profileUrl})).toBeNull();
  });
  it("accepts Gmail and Outlook email identifiers only", () => {
    expect(validateAccountProfileInput({provider:"gmail",label:"Personal Gmail",email:"me@example.com"})).toBeNull();
    expect(validateAccountProfileInput({provider:"outlook",label:"Work",email:"me@example.com"})).toBeNull();
    expect(validateAccountProfileInput({provider:"facebook",label:"Wrong type",email:"me@example.com"})).not.toBeNull();
  });
  it("rejects lookalike hosts, HTTP, credentials, and fragments", () => {
    for (const profileUrl of ["http://instagram.com/name","https://instagram.com.evil.test/name","https://user:pass@instagram.com/name","https://instagram.com/name#x"])
      expect(validateAccountProfileInput({provider:"instagram",label:"Account",profileUrl})).not.toBeNull();
  });
  it("rejects unsupported providers, missing identifiers, and control characters", () => {
    expect(validateAccountProfileInput({provider:"unknown",label:"X",profileUrl:"https://example.com"})).not.toBeNull();
    expect(validateAccountProfileInput({provider:"gmail",label:"X"})).not.toBeNull();
    expect(validateAccountProfileInput({provider:"gmail",label:"Bad\nLabel",email:"me@example.com"})).not.toBeNull();
  });
});
