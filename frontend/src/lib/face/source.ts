import { FACE_MAX_SOURCE_EDGE, FACE_MAX_UPLOAD_BYTES } from "./config";

/**
 * Everything downstream works on `ImageBitmap`: it transfers between threads
 * for free, never needs a DOM, and MediaPipe accepts it as an image source.
 * The caller owns the bitmap (the runtime closes it).
 */
export async function bitmapFromVideo(
  video: HTMLVideoElement,
  maxEdge = FACE_MAX_SOURCE_EDGE,
): Promise<ImageBitmap> {
  if (!video.videoWidth || !video.videoHeight) {
    throw new Error("The camera frame is not ready yet.");
  }

  const { width, height } = fit(video.videoWidth, video.videoHeight, maxEdge);
  return createImageBitmap(video, {
    resizeWidth: width,
    resizeHeight: height,
    resizeQuality: "high",
  });
}

export async function bitmapFromFile(file: File): Promise<ImageBitmap> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Choose an image file (JPEG, PNG or WebP).");
  }
  if (file.size > FACE_MAX_UPLOAD_BYTES) {
    throw new Error("That image is too large. Use one under 25 MB.");
  }

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error("That image could not be read. Try a JPEG or PNG file.");
  }

  const { width, height } = fit(bitmap.width, bitmap.height);
  if (width === bitmap.width && height === bitmap.height) return bitmap;

  const resized = await createImageBitmap(bitmap, {
    resizeWidth: width,
    resizeHeight: height,
    resizeQuality: "high",
  });
  bitmap.close();
  return resized;
}

function fit(width: number, height: number, maxEdge = FACE_MAX_SOURCE_EDGE) {
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}
