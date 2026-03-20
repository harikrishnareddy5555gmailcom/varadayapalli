/**
 * Upload large videos to Cloudflare R2
 */

export async function uploadToR2(file) {

  const uploadUrl = import.meta.env.VITE_R2_UPLOAD_URL;

  if (!uploadUrl) {
    throw new Error("R2 upload url missing");
  }

  const response = await fetch(uploadUrl, {
    method: "PUT",
    headers: {
      "Content-Type": file.type
    },
    body: file
  });

  if (!response.ok) {
    throw new Error("R2 upload failed");
  }

  return uploadUrl.split("?")[0];
}