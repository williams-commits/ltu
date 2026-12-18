import { describe, expect, it } from "vitest";
import { readJsonObjectResponse } from "./auth-response";

describe("wallet authentication responses", () => {
  it("parses JSON objects", async () => {
    const response = new Response(JSON.stringify({ message: "challenge" }));
    await expect(readJsonObjectResponse(response, "Wallet sign-in challenge")).resolves.toEqual({
      message: "challenge",
    });
  });

  it("reports an empty response with its HTTP status", async () => {
    const response = new Response(null, { status: 500 });
    await expect(readJsonObjectResponse(response, "Wallet sign-in verification"))
      .rejects.toThrow("Wallet sign-in verification returned an empty response (HTTP 500).");
  });
});
