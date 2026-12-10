import { FFmpeg } from "@ffmpeg/ffmpeg"
import { fetchFile } from "@ffmpeg/util"
import coreURL from "@ffmpeg/core?url"
import wasmURL from "@ffmpeg/core/wasm?url"

let ffmpegInstance: FFmpeg | null = null
let loadPromise: Promise<FFmpeg> | null = null

async function getFFmpeg(onStatus?: (msg: string) => void): Promise<FFmpeg> {
  if (ffmpegInstance && ffmpegInstance.loaded) {
    return ffmpegInstance
  }
  if (!loadPromise) {
    loadPromise = (async () => {
      onStatus?.("Loading local FFmpeg WebAssembly engine (first time only)...")
      const ff = new FFmpeg()
      await ff.load({ coreURL, wasmURL })
      ffmpegInstance = ff
      return ff
    })()
  }
  try {
    return await loadPromise
  } catch (err) {
    loadPromise = null
    throw err
  }
}

const MIME_MAP: Record<string, string> = {
  mp3: "audio/mpeg",
  wav: "audio/wav",
  aac: "audio/aac",
  flac: "audio/flac",
  ogg: "audio/ogg",
  m4a: "audio/mp4",
}

export async function convertAudioInBrowser(
  file: File,
  outputFormat: string,
  bitrate: string,
  onProgress?: (percent: number, statusText: string) => void
): Promise<{ filename: string; url: string; size: number }> {
  const ff = await getFFmpeg((msg) => onProgress?.(5, msg))

  const progressHandler = ({ progress }: { progress: number }) => {
    const pct = Math.max(10, Math.min(99, Math.round(progress * 100)))
    onProgress?.(pct, `Transcoding locally in browser (${pct}%)...`)
  }
  ff.on("progress", progressHandler)

  const extMatch = file.name.match(/\.([^.]+)$/)
  const inExt = extMatch ? extMatch[1].toLowerCase().replace(/[^a-z0-9]/g, "") : "bin"
  const safeOutFmt = outputFormat.toLowerCase().replace(/[^a-z0-9]/g, "") || "mp3"
  const inName = `input.${inExt}`
  const outName = `output.${safeOutFmt}`

  try {
    onProgress?.(10, "Reading media file into browser memory...")
    await ff.writeFile(inName, await fetchFile(file))

    const args: string[] = ["-i", inName, "-vn"]
    if (safeOutFmt === "mp3") {
      args.push("-c:a", "libmp3lame", "-b:a", bitrate)
    } else if (safeOutFmt === "wav") {
      args.push("-c:a", "pcm_s16le")
    } else if (safeOutFmt === "flac") {
      args.push("-c:a", "flac")
    } else if (safeOutFmt === "ogg") {
      args.push("-c:a", "libvorbis", "-b:a", bitrate)
    } else if (safeOutFmt === "aac" || safeOutFmt === "m4a") {
      args.push("-c:a", "aac", "-b:a", bitrate)
    } else {
      args.push("-b:a", bitrate)
    }
    args.push(outName)

    onProgress?.(15, `Extracting & converting to ${safeOutFmt.toUpperCase()}...`)
    const exitCode = await ff.exec(args)
    if (exitCode !== 0) {
      throw new Error(`FFmpeg WASM exited with code ${exitCode}`)
    }

    const outData = await ff.readFile(outName)
    const bytes =
      outData instanceof Uint8Array
        ? new Uint8Array(outData)
        : new TextEncoder().encode(outData)
    const blob = new Blob([bytes], { type: MIME_MAP[safeOutFmt] || "audio/mpeg" })
    const stem = file.name.replace(/\.[^.]+$/, "") || "audio"
    const filename = `converted_${stem}.${safeOutFmt}`
    const url = URL.createObjectURL(blob)

    onProgress?.(100, "Complete!")
    return { filename, url, size: blob.size }
  } finally {
    ff.off("progress", progressHandler)
    try {
      await ff.deleteFile(inName)
    } catch {
      // ignore cleanup error
    }
    try {
      await ff.deleteFile(outName)
    } catch {
      // ignore cleanup error
    }
  }
}
