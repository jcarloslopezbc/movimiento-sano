// Key under which the browser remembers an unfinished upload so it can resume it (tus). It includes
// the video id: sending the same file to another review never resumes the earlier review's upload.
export function uploadFingerprint(file: Pick<File, "name" | "type" | "size" | "lastModified">, videoId: string): string {
  return ["tus-review", videoId, file.name, file.type, file.size, file.lastModified].join("|");
}
