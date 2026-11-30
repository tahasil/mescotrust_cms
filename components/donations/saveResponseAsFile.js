/**
 * Saves a fetched file response (a receipt PDF) in the browser, using the
 * file name from Content-Disposition. Browser only.
 */
export async function saveResponseAsFile(res, fallbackName = "MESCO-receipt.pdf") {
  const blob = await res.blob();
  const match = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") || "");
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = match?.[1] || fallbackName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
