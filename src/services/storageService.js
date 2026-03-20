import { uploadToCloudinary } from "./cloudinaryService";
import { uploadToR2 } from "./r2Service";

/**
 * MAIN STORAGE ROUTER
 *
 * This decides where the file should go
 *
 * Images → Cloudinary
 * Small Videos (<20MB) → Cloudinary
 * Large Videos (>20MB) → Cloudflare R2
 */


// import { uploadToCloudinary } from "./cloudinaryService"

//import { uploadToCloudinary } from "./cloudinaryService"

export async function uploadFile(file, onProgress) {

  const isVideo = file.type.startsWith("video")

  if (isVideo) {
    return uploadToCloudinary(file, onProgress)
  }

  return uploadToCloudinary(file, onProgress)

}

// export async function uploadFile(file) {

//   if (!file) {
//     throw new Error("No file provided");
//   }

//   const fileType = file.type;
//   const fileSize = file.size;

//   const MB = 1024 * 1024;

//   // IMAGE
//   if (fileType.startsWith("image/")) {
//     return await uploadToCloudinary(file);
//   }

//   // VIDEO
//   if (fileType.startsWith("video/")) {

//     if (fileSize < 20 * MB) {
//       return await uploadToCloudinary(file);
//     }

//     return await uploadToR2(file);
//   }

//   // fallback
//   return await uploadToCloudinary(file);
// }