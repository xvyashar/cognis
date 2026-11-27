export type FaceCanvas = HTMLCanvasElement | OffscreenCanvas;
export type Face2dContext =
  | CanvasRenderingContext2D
  | OffscreenCanvasRenderingContext2D;
export type Canvas2d = { canvas: FaceCanvas; context: Face2dContext };

const UNAVAILABLE = "Canvas 2D is unavailable in this browser.";

/**
 * A DOM canvas where there is a document, an offscreen one in a worker.
 *
 * `readFrequently` decides how the canvas is backed: pixels come back cheaply
 * from a software canvas, but uploading it to WebGL copies it back first, so
 * only canvases the app reads pixels from should set it.
 */
export function createCanvas2d(
  width: number,
  height: number,
  options: { readFrequently?: boolean } = {},
): Canvas2d {
  const settings = { willReadFrequently: options.readFrequently ?? false };

  if (typeof document !== "undefined") {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", settings) as Face2dContext | null;
    if (!context) throw new Error(UNAVAILABLE);
    return { canvas, context };
  }

  const canvas = new OffscreenCanvas(width, height);
  // The "2d" overload is picked at runtime; the union return type is not.
  const context = canvas.getContext("2d", settings) as Face2dContext | null;
  if (!context) throw new Error(UNAVAILABLE);
  return { canvas, context };
}

/** The two context types share every method used here. */
export function context2dOf(canvas: FaceCanvas): Face2dContext {
  const context = (canvas as HTMLCanvasElement).getContext("2d") as Face2dContext | null;
  if (!context) throw new Error(UNAVAILABLE);
  return context;
}
