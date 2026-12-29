import { jest } from "@jest/globals";
import express from "express";
import request from "supertest";
import sharp from "sharp";

const imageProcessor = await import("#utils/imageProcessor.js");
const saveImage = jest.fn().mockResolvedValue({ filename: "fixture.jpg" });
await jest.unstable_mockModule("#utils/imageProcessor.js", () => ({ ...imageProcessor, saveImage }));
await jest.unstable_mockModule("#middleware/auth.js", () => ({
  isAuthenticated: (_req, _res, next) => next(), isAdmin: (_req, _res, next) => next(),
}));
await jest.unstable_mockModule("#middleware/rateLimiter.js", () => ({ uploadLimiter: (_req, _res, next) => next() }));
await jest.unstable_mockModule("#utils/imageUploadLogger.js", () => ({
  imageUploadLogger: Object.fromEntries(["logValidationError", "logUploadStart", "logSharpError", "logStorageError", "logUploadSuccess"].map((name) => [name, jest.fn()])),
}));
const { default: routes } = await import("../images.js");
const app = express();
app.use("/images", routes);
app.use((error, _req, res, _next) => res.status(400).json({ code: error.code }));
const image = await sharp({ create: { width: 8, height: 6, channels: 3, background: "red" } }).png().toBuffer();
const upload = () => request(app).post("/images/profile");

beforeEach(() => saveImage.mockClear());

it("awaits content validation and rejects a disguised vector before storage", async () => {
  const response = await upload().attach("image", Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="8" height="6"/>'), { filename: "image.png", contentType: "image/png" });
  expect(response.status).toBe(400);
  expect(saveImage).not.toHaveBeenCalled();
});

it("accepts a real raster image and stores normalized JPEG output", async () => {
  const response = await upload().attach("image", image, { filename: "image.png", contentType: "image/png" });
  expect(response.status).toBe(201);
  expect(saveImage).toHaveBeenCalledTimes(1);
  expect((await sharp(saveImage.mock.calls[0][0]).metadata()).format).toBe("jpeg");
});

it("rejects extra multipart fields", async () => {
  const response = await upload().field("unexpected", "value").attach("image", image, "image.png");
  expect(response.status).toBe(400);
  expect(response.body.code).toBe("LIMIT_FIELD_COUNT");
  expect(saveImage).not.toHaveBeenCalled();
});

it("rejects multiple files", async () => {
  const response = await upload().attach("image", image, "one.png").attach("image", image, "two.png");
  expect(response.status).toBe(400);
  expect(response.body.code).toBe("LIMIT_FILE_COUNT");
  expect(saveImage).not.toHaveBeenCalled();
});

it("enforces the shared encoded-byte limit before storage", async () => {
  const response = await upload().attach("image", Buffer.alloc(imageProcessor.MAX_FILE_SIZE + 1), "large.png");
  expect(response.status).toBe(400);
  expect(response.body.code).toBe("LIMIT_FILE_SIZE");
  expect(saveImage).not.toHaveBeenCalled();
});
