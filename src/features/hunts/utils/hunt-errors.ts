import { ApiError } from "@/lib/api/error";
import { getErrorMessage } from "@/lib/api/error-message";

/**
 * Plain messages for the 409s of a hunt delete (backend `960b09a`). Deleting a
 * campaign or a drop also deletes the deal behind each drop, in one
 * transaction, so the backend's sentence talks about deals and `POST .../end`.
 * Staff work with drops here, so say it in drop words.
 *
 * - `DEAL_NOT_DELETABLE`: a drop's sale is running now. Nothing was deleted.
 * - `HUNT_DEAL_LAST_DROP`: the last drop of a campaign cannot go on its own.
 */
export function huntDeleteErrorMessage(
  err: unknown,
  what: "campaign" | "drop",
  fallback: string,
): string {
  const code =
    err instanceof ApiError
      ? (err.data as { code?: unknown } | null)?.code
      : undefined;
  if (code === "DEAL_NOT_DELETABLE") {
    return what === "campaign"
      ? "A drop of this campaign is on sale right now, so nothing was deleted. Try again after that drop's slot ends."
      : "This drop is on sale right now, so it was not removed. Try again after its slot ends.";
  }
  if (code === "HUNT_DEAL_LAST_DROP") {
    return "This is the campaign's last drop, so it can't be removed on its own. Delete the whole campaign instead.";
  }
  return getErrorMessage(err, fallback);
}
