import { extname } from "node:path";

const imageTypes: [string, string][] = [
  [".jpg", "image/jpeg"], [".jpeg", "image/jpeg"], [".png", "image/png"],
  [".webp", "image/webp"], [".gif", "image/gif"],
];

function matchesHeader(bytes: Buffer, type: string) {
  const header = bytes.toString("latin1");
  switch (type) {
    case "image/jpeg": return header.startsWith("\xff\xd8\xff");
    case "image/png": return header.startsWith("\x89PNG\r\n\x1a\n");
    case "image/gif": return header.startsWith("GIF87a") || header.startsWith("GIF89a");
    case "image/webp": return header.startsWith("RIFF") && header.slice(8, 12) === "WEBP";
    case "application/pdf": return header.startsWith("%PDF-");
    case "video/webm": return header.startsWith("\x1a\x45\xdf\xa3");
    case "video/mp4":
    case "video/quicktime": return header.slice(4, 8) === "ftyp";
    default: return false;
  }
}

const attachments = new Map<string, string>([...imageTypes, [".pdf", "application/pdf"]]);
const taskMedia = new Map<string, string>([
  ...imageTypes.filter(([extension]) => extension !== ".gif"),
  [".mp4", "video/mp4"], [".mov", "video/quicktime"], [".webm", "video/webm"],
]);

export async function publicUploadType(file: File, category: "attachment" | "taskMedia") {
  const types = category === "attachment" ? attachments : taskMedia;
  const type = types.get(extname(file.name).toLowerCase());
  if (!type) return null;
  const header = Buffer.from(await file.slice(0, 16).arrayBuffer());
  return matchesHeader(header, type) ? type : null;
}
