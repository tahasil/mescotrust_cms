import { FileOutlined, FilePdfOutlined, VideoCameraOutlined } from "@ant-design/icons";

/** The icon shown in place of a picture, so a video doesn't look like a PDF. */
export default function MediaFileIcon({ item, className }) {
  const mimeType = String(item?.mimeType || "");
  if (mimeType === "application/pdf") return <FilePdfOutlined className={className} />;
  if (mimeType.startsWith("video/")) return <VideoCameraOutlined className={className} />;
  return <FileOutlined className={className} />;
}
