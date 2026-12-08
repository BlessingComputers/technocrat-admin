import { describe, expect, it } from "vitest";

import { ApiError } from "@/lib/api/error";

import { huntDeleteErrorMessage } from "./hunt-errors";

const conflict = (code: string) =>
  new ApiError("Request failed with status 409", 409, {
    message: "Deal DEAL-1 is active — End an ACTIVE deal first (POST .../end)",
    code,
  });

describe("huntDeleteErrorMessage", () => {
  it("says a live drop blocks the delete, in drop words", () => {
    expect(huntDeleteErrorMessage(conflict("DEAL_NOT_DELETABLE"), "campaign", "x")).toMatch(
      /^A drop of this campaign is on sale right now/,
    );
    expect(huntDeleteErrorMessage(conflict("DEAL_NOT_DELETABLE"), "drop", "x")).toMatch(
      /^This drop is on sale right now/,
    );
  });

  it("points the last drop at deleting the campaign", () => {
    expect(huntDeleteErrorMessage(conflict("HUNT_DEAL_LAST_DROP"), "drop", "x")).toMatch(
      /Delete the whole campaign instead\.$/,
    );
  });

  it("keeps the backend sentence for other errors", () => {
    const err = new ApiError("Request failed with status 404", 404, { message: "Campaign not found" });
    expect(huntDeleteErrorMessage(err, "campaign", "x")).toBe("Campaign not found");
  });
});
