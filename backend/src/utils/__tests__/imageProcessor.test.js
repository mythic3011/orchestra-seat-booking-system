import sharp from "sharp";
import {
  validateImage, MAX_FILE_SIZE, MAX_INPUT_PIXELS, processProfileImage,
  processPerformanceImage, processVenueImage, generateThumbnail, convertToWebP, getImageMetadata,
} from "../imageProcessor.js";

const create = () => sharp({ create: { width: 8, height: 6, channels: 3, background: "red" } });
const file = (buffer, mimetype = "image/png") => ({ buffer, size: buffer.length, mimetype });

describe("image input validation", () => {
  it.each(["jpeg", "png", "webp"])("accepts a real %s image and normalizes profile output", async (format) => {
    const input = await create().toFormat(format).toBuffer();
    await expect(validateImage(file(input, `image/${format}`))).resolves.toBeUndefined();
    const { width, height, format: outputFormat } = await sharp(await processProfileImage(input)).metadata();
    expect({ width, height, format: outputFormat }).toEqual({ width: 300, height: 300, format: "jpeg" });
  });

  it("rejects nonimages and vector/GIF payloads disguised with an allowed MIME type", async () => {
    const payloads = [Buffer.from("not an image"), Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="8" height="6"/>'), await create().gif().toBuffer()];
    for (const input of payloads) {
      await expect(validateImage(file(input))).rejects.toThrow(/Invalid file type or image dimensions/);
    }
  });

  it("checks actual buffer size even when declared size is smaller", async () => {
    await expect(validateImage({ ...file(Buffer.alloc(MAX_FILE_SIZE + 1)), size: 1 })).rejects.toThrow(/5MB/);
  });

  it("rejects missing buffers rather than passing strings to the file-opening decoder", async () => {
    await expect(validateImage({ mimetype: "image/jpeg", buffer: "fixture.jpg", size: 1 })).rejects.toThrow(/No image data/);
    await expect(validateImage(file(Buffer.alloc(0)))).rejects.toThrow(/No image data/);
  });

  it("bounds decoded pixels in validation and every processing entry point", async () => {
    const input = await create().jpeg().toBuffer();
    const marker = input.indexOf(Buffer.from([0xff, 0xc0]));
    expect(marker).toBeGreaterThan(0);
    // A small JPEG header can advertise a huge raster without allocating it in the test.
    input.writeUInt16BE(10_000, marker + 5);
    input.writeUInt16BE(10_000, marker + 7);
    const metadata = await sharp(input, { limitInputPixels: false }).metadata();
    expect(metadata.width * metadata.height).toBeGreaterThan(MAX_INPUT_PIXELS);
    await expect(validateImage(file(input, "image/jpeg"))).rejects.toThrow(/Invalid file type or image dimensions/);
    for (const process of [processProfileImage, processPerformanceImage, processVenueImage, generateThumbnail, convertToWebP, getImageMetadata]) {
      await expect(process(input)).rejects.toThrow(/pixel limit/);
    }
  });
});
