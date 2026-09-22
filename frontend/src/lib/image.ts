/**
 * Уменьшение фото перед загрузкой: снимок с телефона — это 3–8 МБ, а серверу
 * нужен квадрат 256 px. `imageOrientation: "from-image"` разворачивает кадр по
 * EXIF, иначе портрет уехал бы набок.
 */
export async function downscale(file: File, max = 1024): Promise<Blob> {
    try {
        const bitmap = await createImageBitmap(file, {
            imageOrientation: "from-image",
        });
        const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
        const width = Math.round(bitmap.width * scale);
        const height = Math.round(bitmap.height * scale);
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) return file;
        ctx.drawImage(bitmap, 0, 0, width, height);
        bitmap.close();
        const blob = await new Promise<Blob | null>((resolve) =>
            canvas.toBlob(resolve, "image/webp", 0.9),
        );
        return blob ?? file;
    } catch {
        // Старый браузер — пусть уменьшает сервер.
        return file;
    }
}
