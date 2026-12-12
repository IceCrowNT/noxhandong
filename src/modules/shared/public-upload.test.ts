import { describe, expect, it } from "vitest";
import { publicUploadType } from "./public-upload";

describe("public upload types", () => {
  it("accepts a PDF attachment even when the browser omits its MIME type", async () => {
    const pdf = new File(["%PDF-1.7"], "receipt.PDF");
    expect(await publicUploadType(pdf, "attachment")).toBe("application/pdf");
    expect(await publicUploadType(pdf, "taskMedia")).toBeNull();
  });

  it("requires a supported extension and matching file header", async () => {
    const renamed = new File(["ordinary text"], "photo.jpg", { type: "image/jpeg" });
    const wrongExtension = new File(["GIF89a"], "photo.txt", { type: "image/gif" });
    expect(await publicUploadType(renamed, "attachment")).toBeNull();
    expect(await publicUploadType(wrongExtension, "attachment")).toBeNull();
  });
});
