import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/client/api";
import { failedField, locationShown, whereMade } from "./new-project-model";

describe("New project dialog (F-A5, mockup project-baru)", () => {
  it("names the folder it will make from the project's name, under the server's projects folder", () => {
    expect(whereMade("D:/aidlc-projects", "Leave requests")).toBe("D:/aidlc-projects/leave-requests");
    expect(whereMade("D:/aidlc-projects", "  ")).toBeNull();
    expect(whereMade(null, "Leave requests")).toBeNull();
  });

  it("tells a folder from a GitHub address as it is typed, and says what is wrong before Create", () => {
    expect(locationShown("D:/work/shop-checkout")).toEqual({ kind: "folder", label: "Folder on this computer" });
    expect(locationShown("https://github.com/new-order-aidlc/leave-requests")).toEqual({ kind: "github", label: "GitHub" });
    expect(locationShown("work/app")).toMatchObject({ problem: expect.stringContaining("full path") });
    expect(locationShown(" ")).toBeNull();
  });

  it("puts the API's answer under the field it is about", () => {
    expect(failedField(new ApiError(409, "duplicate", "taken"))).toBe("name");
    expect(failedField(new ApiError(400, "bad_request", "no main"))).toBe("location");
    expect(failedField(new ApiError(403, "forbidden", "ask"))).toBe("form");
    expect(failedField(new Error("network"))).toBe("form");
  });
});
