/**
 * Detect whether the current device is a personal computer (desktop/laptop)
 * rather than a phone or tablet. This deliberately avoids viewport dimensions:
 * a narrow desktop window is still a PC, and a large tablet is still mobile.
 *
 * Signals used, in order of reliability:
 * 1. User-Agent Client Hints (`navigator.userAgentData.mobile`) where available.
 * 2. Mobile/tablet tokens in the user agent string.
 * 3. Pointer/hover media features (coarse pointer + no hover means touch-first).
 * 4. Touch-point count as a last resort (iPadOS desktop UA exposes touch points).
 */
type UserAgentDataLike = {
  mobile?: boolean;
  platform?: string;
};

const MOBILE_UA_PATTERN =
  /Android|iPhone|iPod|iPad|Mobile|Tablet|Silk|Kindle|Opera Mini|IEMobile|BlackBerry|webOS/i;

export function isDesktopDevice(): boolean {
  if (typeof navigator === "undefined") return false;

  const userAgent = navigator.userAgent ?? "";
  const uaData = (navigator as Navigator & { userAgentData?: UserAgentDataLike }).userAgentData;

  if (typeof uaData?.mobile === "boolean") {
    if (uaData.mobile) return false;
    // A desktop client hint still needs the UA guard: some mobile browsers in
    // "request desktop site" mode report mobile:false with an Android/iPhone UA.
    return !MOBILE_UA_PATTERN.test(userAgent);
  }

  if (MOBILE_UA_PATTERN.test(userAgent)) return false;

  // iPadOS 13+ reports a Macintosh user agent but exposes touch points.
  if (/Macintosh/i.test(userAgent) && navigator.maxTouchPoints > 1) return false;

  if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
    const coarsePointer = window.matchMedia("(pointer: coarse)").matches;
    const noHover = window.matchMedia("(hover: none)").matches;
    if (coarsePointer && noHover) return false;
  }

  return true;
}
