import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { NotificationPreferencesDto } from "@starterkit/shared/contracts/notifications";
import { NotificationSettings, quietHours } from "./notification-settings";

const value: NotificationPreferencesDto = { animateBell: true, liveUpdates: true, email: true, timeZone: "Asia/Jakarta", quietStart: "21:00", quietEnd: "07:00", version: 1 };
const html = (v: NotificationPreferencesDto | undefined) => renderToStaticMarkup(createElement(NotificationSettings, { value: v, busy: null, onSave: () => {} }));

describe("notification settings", () => {
  it("offers email and quiet hours, with their times and time zone", () => {
    const out = html(value);
    for (const name of ["Animate unread bell", "Email", "Quiet hours", "Quiet hours start", "Quiet hours end"]) expect(out).toContain(`aria-label="${name}"`);
    expect(out).toContain('value="21:00"');
    expect(out).toContain("Asia/Jakarta");
  });
  it("email off hides quiet hours, which only hold emails; no times while quiet hours are off", () => {
    expect(html({ ...value, email: false })).not.toContain("Quiet hours");
    expect(html({ ...value, quietStart: null, quietEnd: null })).not.toContain("Quiet hours start");
  });
  it("a page without the bell offers no bell motion, and still email", () => {
    const out = renderToStaticMarkup(createElement(NotificationSettings, { value, busy: null, bell: false, onSave: () => {} }));
    expect(out).not.toContain("Animate unread bell");
    expect(out).toContain('aria-label="Email"');
  });
  it("nothing can be changed before the saved choices are known", () => {
    expect(html(undefined).match(/disabled=""/g)).toHaveLength(2);
  });
  it("saves both times together, and only a real change", () => {
    expect(quietHours(value, "quietStart", "22:30")).toEqual({ quietStart: "22:30", quietEnd: "07:00" });
    for (const time of ["", "21:00", "07:00"]) expect(quietHours(value, "quietStart", time)).toBeNull();
  });
});
