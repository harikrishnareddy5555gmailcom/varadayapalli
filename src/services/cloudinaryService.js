/**
 * Upload file to Cloudinary
 * Used for images and small videos
 */
export function uploadToCloudinary(file, onProgress, signal) {

  return new Promise((resolve, reject) => {

    const xhr = new XMLHttpRequest();

    const cloudName = import.meta.env.VITE_CLOUDINARY_NAME;
    const preset = import.meta.env.VITE_CLOUDINARY_PRESET;

    const url = `https://api.cloudinary.com/v1_1/${cloudName}/auto/upload`;

    const formData = new FormData();
    formData.append("file", file);
    formData.append("upload_preset", preset);

    xhr.open("POST", url);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) {
        const percent = Math.round((event.loaded / event.total) * 100);
        onProgress(percent);
      }
    };

    xhr.onload = () => {
      const res = JSON.parse(xhr.responseText);
      resolve(res.secure_url);
    };

    xhr.onerror = () => reject("Upload failed");

    // 🔥 abort support
    if (signal) {
      signal.addEventListener("abort", () => {
        xhr.abort();
        reject("Cancelled by user");
      });
    }

    xhr.send(formData);

  });
}

// export async function uploadToCloudinary(file, onProgress) {

//   return new Promise((resolve, reject) => {

//     const cloudName = import.meta.env.VITE_CLOUDINARY_NAME
//     const preset = import.meta.env.VITE_CLOUDINARY_PRESET

//     const url = `https://api.cloudinary.com/v1_1/${cloudName}/auto/upload`

//     const formData = new FormData()
//     formData.append("file", file)
//     formData.append("upload_preset", preset)

//     const xhr = new XMLHttpRequest()

//     xhr.open("POST", url)

//     xhr.upload.onprogress = (event) => {
//       if (event.lengthComputable && onProgress) {
//         const percent = Math.round((event.loaded / event.total) * 100)
//         onProgress(percent)
//       }
//     }

//     xhr.onload = () => {
//       const response = JSON.parse(xhr.responseText)
//       resolve(response.secure_url)
//     }

//     xhr.onerror = () => reject("Upload failed")

//     xhr.send(formData)

//   })
// }






// export async function uploadToCloudinary(file, onProgress) {

//   return new Promise((resolve, reject) => {

//     const cloudName = import.meta.env.VITE_CLOUDINARY_NAME
//     const preset = import.meta.env.VITE_CLOUDINARY_PRESET

//     const url = `https://api.cloudinary.com/v1_1/${cloudName}/auto/upload`

//     const formData = new FormData()
//     formData.append("file", file)
//     formData.append("upload_preset", preset)

//     const xhr = new XMLHttpRequest()

//     xhr.open("POST", url)

//     xhr.upload.onprogress = (event) => {
//       if (event.lengthComputable && onProgress) {
//         const percent = Math.round((event.loaded / event.total) * 100)
//         onProgress(percent)
//       }
//     }

//     xhr.onload = () => {
//       const response = JSON.parse(xhr.responseText)
//       resolve(response.secure_url)
//     }

//     xhr.onerror = () => reject("Upload failed")

//     xhr.send(formData)

//   })
// }

// export async function uploadToCloudinary(file) {

//   const cloudName = import.meta.env.VITE_CLOUDINARY_NAME;
//   const uploadPreset = import.meta.env.VITE_CLOUDINARY_PRESET;

//   if (!cloudName || !uploadPreset) {
//     throw new Error("Cloudinary environment variables missing");
//   }

//   const url = `https://api.cloudinary.com/v1_1/${cloudName}/auto/upload`;

//   const formData = new FormData();
//   formData.append("file", file);
//   formData.append("upload_preset", uploadPreset);

//   const response = await fetch(url, {
//     method: "POST",
//     body: formData,
//   });

//   if (!response.ok) {
//     throw new Error("Cloudinary upload failed");
//   }

//   const data = await response.json();

//   return data.secure_url;
// }