import multer from "multer";
import { MAX_FILE_SIZE, isSupportedImageMimeType } from "#utils/imageProcessor.js";

const storage = multer.memoryStorage();

const fileFilter = (req, file, cb) => {
  if (isSupportedImageMimeType(file.mimetype)) {
    cb(null, true);
  } else {
    cb(
      new Error("Invalid file type. Only JPEG, JPG, PNG, and WebP images are allowed."),
      false
    );
  }
};

const limits = {
  fileSize: MAX_FILE_SIZE,
};

export const uploadSingle = multer({
  storage,
  fileFilter,
  limits: { ...limits, files: 1, fields: 0 },
}).single("image");

export const uploadMultiple = multer({
  storage,
  fileFilter,
  limits,
}).array("images", 5);

export const uploadFields = multer({
  storage,
  fileFilter,
  limits,
}).fields([
  { name: "profileImage", maxCount: 1 },
  { name: "performanceImage", maxCount: 1 },
  { name: "venueImage", maxCount: 1 },
]);

export default {
  uploadSingle,
  uploadMultiple,
  uploadFields,
};
