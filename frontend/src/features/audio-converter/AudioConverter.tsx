import React, { useState, useEffect } from "react"
import confetti from "canvas-confetti"
import {
  Download,
  Trash2,
  RefreshCw,
  CheckCircle2,
  Volume2,
  Sparkles,
  AlertCircle,
} from "lucide-react"
import { Button } from "../shared/ui/button"
import { Card, CardContent } from "../shared/ui/card"
import { Progress } from "../shared/ui/progress"
import { FileUpload } from "../shared/ui/file-upload"
import { PrivacyBadge } from "../shared/ui/privacy-badge"
import { cn, formatBytes } from "../shared/utils"
import { convertAudioInBrowser } from "./audio-engine"

const AUDIO_FORMATS = [
  { id: "mp3", label: "MP3 (Universal & Highly Compatible)" },
  { id: "wav", label: "WAV (Uncompressed Studio Lossless)" },
  { id: "aac", label: "AAC (High Quality Apple / Mobile)" },
  { id: "flac", label: "FLAC (High-Fidelity Lossless)" },
  { id: "ogg", label: "OGG (Vorbis Open Audio Format)" },
  { id: "m4a", label: "M4A (MPEG-4 Audio)" },
]

const BITRATES = [
  { id: "320k", label: "320 kbps (Extreme Quality)" },
  { id: "256k", label: "256 kbps (High Quality)" },
  { id: "192k", label: "192 kbps (Standard)" },
  { id: "128k", label: "128 kbps (Compact Size)" },
]

interface AudioConverterProps {
  initialFile?: File | null
  onClearInitialFile?: () => void
}

const AudioConverter: React.FC<AudioConverterProps> = ({
  initialFile,
  onClearInitialFile,
}) => {
  const [files, setFiles] = useState<File[]>([])

  useEffect(() => {
    if (initialFile) {
      setFiles([initialFile])
      setConvertedResult(null)
      setError(null)
      onClearInitialFile?.()
    }
  }, [initialFile, onClearInitialFile])
  const [targetFormat, setTargetFormat] = useState("mp3")
  const [bitrate, setBitrate] = useState("320k")
  const [isConverting, setIsConverting] = useState(false)
  const [progress, setProgress] = useState(0)
  const [statusMessage, setStatusMessage] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [convertedResult, setConvertedResult] = useState<{
    filename: string
    url: string
    size: number
  } | null>(null)

  useEffect(() => {
    return () => {
      if (convertedResult?.url) URL.revokeObjectURL(convertedResult.url)
    }
  }, [convertedResult])

  const handleConvert = async () => {
    if (files.length === 0) return
    setIsConverting(true)
    setConvertedResult(null)
    setError(null)
    setProgress(2)
    setStatusMessage("Initializing local FFmpeg WebAssembly...")

    try {
      const res = await convertAudioInBrowser(
        files[0],
        targetFormat,
        bitrate,
        (pct, msg) => {
          setProgress(pct)
          setStatusMessage(msg)
        }
      )
      setConvertedResult(res)
      confetti({
        particleCount: 70,
        spread: 60,
        origin: { y: 0.6 },
      })
    } catch (err) {
      console.error("Audio conversion error:", err)
      setError(
        err instanceof Error
          ? err.message
          : "Local audio conversion failed. Please verify the file format."
      )
    } finally {
      setIsConverting(false)
    }
  }

  const downloadFile = (url: string, filename: string) => {
    const link = document.createElement("a")
    link.href = url
    link.download = filename
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <Card className="border-purple-500/25 shadow-xl">
        <CardContent className="p-6 sm:p-8 space-y-6">
          <PrivacyBadge
            mode="local"
            label="100% Private • Processed Locally via FFmpeg WebAssembly"
            detail="Audio & video files never leave your device"
          />

          <FileUpload
            files={files}
            multiple={false}
            onChange={(newFiles) => {
              setFiles(newFiles.slice(0, 1))
              setError(null)
            }}
            onRemove={() => {
              setFiles([])
              setConvertedResult(null)
              setError(null)
            }}
            accept={{
              "audio/*": [".mp3", ".wav", ".aac", ".flac", ".ogg", ".m4a", ".wma"],
              "video/*": [".mp4", ".mov", ".mkv", ".webm", ".avi", ".flv"],
            }}
            title="Upload Audio or Video File"
            description="Extract audio track from video or convert between audio formats locally"
          />

          {/* Target Format Pills */}
          <div className="space-y-3 pt-2">
            <label className="text-xs font-bold text-zinc-600 dark:text-zinc-400 uppercase tracking-wider">
              Target Audio Format
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {AUDIO_FORMATS.map((fmt) => {
                const isSelected = targetFormat === fmt.id
                return (
                  <button
                    key={fmt.id}
                    type="button"
                    onClick={() => setTargetFormat(fmt.id)}
                    className={cn(
                      "p-3 rounded-xl border text-left transition-all flex flex-col gap-1",
                      isSelected
                        ? "bg-purple-600 text-white border-purple-600 shadow-lg shadow-purple-500/25 scale-[1.02]"
                        : "bg-zinc-50 dark:bg-zinc-800/60 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700 hover:border-purple-400"
                    )}
                  >
                    <span className="text-xs font-bold uppercase">{fmt.id}</span>
                    <span
                      className={cn(
                        "text-[11px] truncate",
                        isSelected ? "text-purple-100" : "text-zinc-500 dark:text-zinc-400"
                      )}
                    >
                      {fmt.label}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>

          {/* Bitrate Selector */}
          <div className="space-y-3 pt-2">
            <label className="text-xs font-bold text-zinc-600 dark:text-zinc-400 uppercase tracking-wider">
              Audio Bitrate
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {BITRATES.map((b) => {
                const isSelected = bitrate === b.id
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setBitrate(b.id)}
                    className={cn(
                      "p-2.5 rounded-xl border text-center transition-all",
                      isSelected
                        ? "bg-fuchsia-600 text-white border-fuchsia-600 shadow-md shadow-fuchsia-500/20"
                        : "bg-zinc-50 dark:bg-zinc-800/60 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700 hover:border-fuchsia-400"
                    )}
                  >
                    <span className="text-xs font-bold block">{b.id}</span>
                    <span
                      className={cn(
                        "text-[10px]",
                        isSelected ? "text-fuchsia-100" : "text-zinc-500"
                      )}
                    >
                      {b.label.split("(")[1]?.replace(")", "")}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>

          {error && (
            <div className="flex items-center gap-2 p-3 rounded-xl bg-red-500/10 border border-red-500/25 text-xs font-semibold text-red-600 dark:text-red-400">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Action Row */}
          <div className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-zinc-200/60 dark:border-zinc-800/60">
            <span className="text-xs text-zinc-500">
              {files.length > 0 ? files[0].name : "No file chosen"}
            </span>

            <div className="flex items-center gap-3">
              {files.length > 0 && (
                <Button
                  variant="outline"
                  onClick={() => {
                    setFiles([])
                    setConvertedResult(null)
                    setError(null)
                  }}
                  className="gap-1.5 text-xs text-zinc-600 dark:text-zinc-400"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Clear
                </Button>
              )}

              <Button
                onClick={handleConvert}
                disabled={files.length === 0 || isConverting}
                variant="gradient"
                className="font-bold gap-2"
                size="lg"
              >
                {isConverting ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    Converting Locally...
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    Extract & Convert Audio
                  </>
                )}
              </Button>
            </div>
          </div>

          {isConverting && (
            <div className="space-y-2 pt-1">
              <div className="flex justify-between text-xs font-semibold text-zinc-500">
                <span>{statusMessage || "Transcoding in browser..."}</span>
                <span>{progress}%</span>
              </div>
              <Progress value={progress} />
            </div>
          )}
        </CardContent>
      </Card>

      {/* Result Card */}
      {convertedResult && (
        <Card className="border-emerald-500/30 shadow-2xl">
          <CardContent className="p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                <CheckCircle2 className="w-5 h-5 text-emerald-500" />
                Local Audio Conversion Complete
              </h3>
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-between gap-4 p-4 rounded-xl bg-zinc-50 dark:bg-zinc-800/80 border border-zinc-200 dark:border-zinc-700">
              <div className="flex items-center gap-3 w-full sm:w-auto">
                <div className="p-3 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 shrink-0">
                  <Volume2 className="w-6 h-6" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-zinc-800 dark:text-zinc-200 truncate">
                    {convertedResult.filename}
                  </p>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    {targetFormat.toUpperCase()} • {bitrate} • {formatBytes(convertedResult.size)}
                  </p>
                </div>
              </div>

              {/* Audio preview player */}
              <audio
                controls
                src={convertedResult.url}
                className="h-10 w-full sm:w-64 shrink-0"
              />

              <Button
                onClick={() =>
                  downloadFile(convertedResult.url, convertedResult.filename)
                }
                className="gap-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold shrink-0 w-full sm:w-auto"
              >
                <Download className="w-4 h-4" />
                Download Audio
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}

export default AudioConverter
