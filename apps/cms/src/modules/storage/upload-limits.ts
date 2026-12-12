export const MAX_MEDIA_IMAGE_BYTES=5*1024*1024;
export const MAX_MEDIA_VIDEO_BYTES=50*1024*1024;
export const MAX_MEDIA_FILE_BYTES=10*1024*1024;
export const isBannerVideo=(mimeType:string)=>['video/mp4','video/webm'].includes(mimeType);

export function mediaUploadLimit(mimeType:string){
 if(mimeType.startsWith('image/'))return MAX_MEDIA_IMAGE_BYTES;
 return isBannerVideo(mimeType)?MAX_MEDIA_VIDEO_BYTES:MAX_MEDIA_FILE_BYTES;
}

export function mediaUploadLimitMessage(mimeType:string){
 if(mimeType.startsWith('image/'))return 'Ảnh vượt quá 5 MB.';
 return isBannerVideo(mimeType)?'Video vượt quá 50 MB.':'Tệp vượt quá 10 MB.';
}
