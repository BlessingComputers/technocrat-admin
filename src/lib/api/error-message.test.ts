import { describe, expect, it } from "vitest";
import { ApiError } from "./error";
import { getErrorMessage } from "./error-message";

describe("getErrorMessage", () => {
  it("surfaces a payment domainGuard `{ error }` body instead of the generic 403 text", () => {
    const err = new ApiError("Request failed with status 403", 403, {
      error: "Origin not permitted",
    });
    expect(getErrorMessage(err)).toBe("Origin not permitted");
  });

  it("keeps the generic 403 text when the body has no message", () => {
    const err = new ApiError("Request failed with status 403", 403, {});
    expect(getErrorMessage(err)).toBe("You don't have permission to do that.");
  });
});
