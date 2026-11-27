import { FACE_MAX_SOURCE_EDGE, FACE_MAX_UPLOAD_BYTES } from "./config";

export async function canvasFromVideo(video: HTMLVideoElement): Promise<HTMLCanvasElement> {
  if (!video.videoWidth || !video.videoHeight) {
    throw new Error("The camera frame is not ready yet.");
  }

  const { width, height } = fit(video.videoWidth, video.videoHeight);
  const canvas = createCanvas(width, height);
  context2d(canvas).drawImage(video, 0, 0, width, height);
  return canvas;
}

export async function canvasFromFile(file: File): Promise<HTMLCanvasElement> {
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

  try {
    const { width, height } = fit(bitmap.width, bitmap.height);
    const canvas = createCanvas(width, height);
    context2d(canvas).drawImage(bitmap, 0, 0, width, height);
    return canvas;
  } finally {
    bitmap.close();
  }
}

function fit(width: number, height: number) {
  const scale = Math.min(1, FACE_MAX_SOURCE_EDGE / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

function createCanvas(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function context2d(canvas: HTMLCanvasElement) {
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas 2D is unavailable in this browser.");
  return context;
}
