self.onmessage = async ({ data: { width, height, pixels } }) => {
  try {
    const { encode } = await import("/dist/index.js");
    const imageData = new ImageData(new Uint8ClampedArray(pixels), width, height);
    const jpeg = await encode(imageData, {
      distance: 1,
      chromaSubsampling: "420",
      progressive: true,
    });
    self.postMessage({
      ok: true,
      length: jpeg.length,
      first: jpeg[0],
      second: jpeg[1],
    });
  } catch (error) {
    self.postMessage({ ok: false, message: String(error?.stack ?? error) });
  }
};
