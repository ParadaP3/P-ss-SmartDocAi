/** คำนวณ SHA256 ของไฟล์ (hex) ด้วย Web Crypto API */
export const sha256File = async (file: Blob): Promise<string> => {
  const buf = await file.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
};
