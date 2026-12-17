export const FILE_TYPES = ["ZIP", "PDF", "PSD", "AI", "FIG", "SVG", "PNG", "EPUB", "PPTX", "DOCX", "OTHER"];
// Allowed upload extensions and the file type label each one gets
export const EXT_TO_TYPE = {
  zip: "ZIP", rar: "ZIP", "7z": "ZIP", pdf: "PDF", psd: "PSD", ai: "AI", fig: "FIG", sketch: "FIG",
  svg: "SVG", png: "PNG", jpg: "PNG", jpeg: "PNG", epub: "EPUB", pptx: "PPTX", ppt: "PPTX",
  docx: "DOCX", xlsx: "OTHER", ttf: "OTHER", otf: "OTHER",
};
export const ROLES = ["buyer", "seller", "admin"];
export const formatBytes = (b) => (b < 1024 ? `${b} B` : b < 1048576 ? `${(b / 1024).toFixed(1)} KB` : `${(b / 1048576).toFixed(2)} MB`);
