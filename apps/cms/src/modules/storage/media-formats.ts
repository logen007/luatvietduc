const formats: Record<string, string> = {
 jpg:'image/jpeg', jpeg:'image/jpeg', png:'image/png', webp:'image/webp',
 avif:'image/avif', gif:'image/gif', svg:'image/svg+xml',
 pdf:'application/pdf', mp4:'video/mp4', webm:'video/webm',
 mp3:'audio/mpeg', wav:'audio/wav', ogg:'audio/ogg',
};
export const mediaMimeTypes = [...new Set(Object.values(formats))];
export const imageFormatLabel = 'JPG, PNG, WebP, AVIF, GIF, SVG';
export const mediaAccept = Object.keys(formats).map(ext=>'.'+ext).join(',');
export function mediaFilenameType(filename: string) {
 const extension = /\.([a-z0-9]+)$/i.exec(filename)?.[1].toLowerCase();
 return extension && Object.hasOwn(formats,extension) ? formats[extension] : undefined;
}
export function unsupportedMediaFormat(filename: string) {
 const extension = /\.[a-z0-9]+$/i.exec(filename)?.[0];
 return (extension ? `Định dạng ${extension} chưa được hỗ trợ.` : 'Tên tệp thiếu đuôi định dạng.') +
  ` Ảnh hỗ trợ ${imageFormatLabel}. Tệp khác hỗ trợ PDF, MP4, WebM, MP3, WAV và OGG.`;
}
