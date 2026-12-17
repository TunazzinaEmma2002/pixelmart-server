import path from "node:path";
import { finished } from "node:stream/promises";
import multer from "multer";
import { badRequest } from "../../utils/httpError.js";
import { EXT_TO_TYPE, formatBytes } from "../../utils/constants.js";

// Runs multer with the size limit from config (4 MB). The file stays in memory, then goes to GridFS.
export const receiveFile = (req, res, next) =>
  multer({ storage: multer.memoryStorage(), limits: { fileSize: req.ctx.config.maxFileBytes, files: 1 } }).single("file")(req, res, next);

const safeName = (n) => path.basename(n).replace(/[^\w.\- ]+/g, "_").slice(0, 120);

// The digital product file is stored privately in MongoDB GridFS. Only a file id is saved on the product.
export async function uploadProductFile(req, res) {
  if (!req.file) throw badRequest("Choose a file to upload");
  const ext = path.extname(req.file.originalname).slice(1).toLowerCase();
  const fileType = EXT_TO_TYPE[ext];
  if (!fileType) throw badRequest(`.${ext || "unknown"} files are not allowed. Use: ${Object.keys(EXT_TO_TYPE).join(", ")}`);
  if (!req.file.size) throw badRequest("The file is empty");
  const bucket = await req.bucket();
  const name = safeName(req.file.originalname);
  const stream = bucket.openUploadStream(name, { metadata: { ownerId: req.user._id, fileType, size: req.file.size, uploadedAt: new Date() } });
  stream.end(req.file.buffer);
  await finished(stream);
  res.status(201).json({ success: true, data: { fileId: String(stream.id), fileName: name, fileType, size: req.file.size, sizeLabel: formatBytes(req.file.size) } });
}

// Streams a stored file to an already authorised buyer.
export async function streamFile(req, res, fileId, downloadName) {
  const bucket = await req.bucket();
  const file = await req.db.collection("productFiles.files").findOne({ _id: fileId });
  if (!file) return false;
  res.setHeader("Content-Type", "application/octet-stream");
  res.setHeader("Content-Length", String(file.length));
  res.setHeader("Content-Disposition", `attachment; filename="${safeName(downloadName || file.filename)}"`);
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cache-Control", "private, no-store");
  await new Promise((resolve, reject) => {
    const s = bucket.openDownloadStream(fileId);
    s.on("error", reject); s.on("end", resolve); s.pipe(res);
  });
  return true;
}

export async function deleteFile(req, fileId) {
  try { await (await req.bucket()).delete(fileId); } catch { /* already gone */ }
}
