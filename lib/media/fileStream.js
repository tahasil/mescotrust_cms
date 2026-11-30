import { createReadStream } from "fs";

/**
 * A file on disk as a web stream that stops reading when the browser cancels.
 *
 * Use this instead of Readable.toWeb(createReadStream(...)) in route handlers.
 * toWeb() keeps pushing data after a cancelled range request (a visitor skips
 * a slider video, closes a PDF) and throws "Invalid state: Controller is
 * already closed" as an uncaught exception in the server process.
 */
export function fileToWebStream(absolutePath, options) {
  let file;
  return new ReadableStream({
    start(controller) {
      file = createReadStream(absolutePath, options);
      file.on("data", (chunk) => {
        try {
          controller.enqueue(new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.byteLength));
          if (controller.desiredSize !== null && controller.desiredSize <= 0) file.pause();
        } catch {
          file.destroy();
        }
      });
      file.once("end", () => {
        try { controller.close(); } catch { /* already cancelled */ }
      });
      file.once("error", (error) => {
        try { controller.error(error); } catch { /* already cancelled */ }
      });
    },
    pull() {
      file?.resume();
    },
    cancel() {
      file?.destroy();
    },
  });
}
