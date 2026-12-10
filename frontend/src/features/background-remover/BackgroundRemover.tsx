import React, { useState, useEffect, useMemo } from "react"
import axios from "axios"
import confetti from "canvas-confetti"
import {
  Sparkles,
  Download,
  Trash2,
  RefreshCw,
  CheckCircle2,
  SlidersHorizontal,
  Paintbrush,
  SplitSquareHorizontal,
  UserCheck,
  Layers,
  Zap,
  Palette,
  Cpu,
  ShieldCheck,
  Server,
  AlertCircle,
} from "lucide-react"
import { Button } from "../shared/ui/button"
import { Card, CardContent } from "../shared/ui/card"
import { Progress } from "../shared/ui/progress"
import { Slider } from "../shared/ui/slider"
import { Switch } from "../shared/ui/switch"
import { FileUpload } from "../shared/ui/file-upload"
import { ImageComparisonSlider } from "./ImageComparisonSlider"
import { BrushRefineEditor } from "./BrushRefineEditor"
import { PrivacyBadge } from "../shared/ui/privacy-badge"
import { cn } from "../shared/utils"
import { API_URL } from "../shared/config"

interface ProcessedFile {
  filename: string
  url: string
  preview_url?: string
  model?: string
  isLocalBlob?: boolean
}

const BROWSER_MODELS = [
  {
    id: "isnet_fp16" as const,
    name: "Browser Balanced (IS-Net FP16)",
    badge: "Recommended",
    desc: "High accuracy & fast local WebAssembly/WebGPU inference",
    icon: Sparkles,
  },
  {
    id: "isnet" as const,
    name: "Browser High-Precision (IS-Net)",
    badge: "Max Detail",
    desc: "Full-precision local ONNX model for finest edges",
    icon: Cpu,
  },
  {
    id: "isnet_quint8" as const,
    name: "Browser Fast (Quantized)",
    badge: "Fastest",
    desc: "Smallest download & quickest local processing",
    icon: Zap,
  },
]

const SERVER_MODELS = [
  {
    id: "isnet-general-use",
    name: "Auto High-Precision",
    badge: "Recommended",
    desc: "Sharp edges for products, people & objects (IS-Net DIS)",
    icon: Sparkles,
  },
  {
    id: "birefnet-general-lite",
    name: "Ultra HD (BiRefNet)",
    badge: "Max Detail",
    desc: "Best for complex backgrounds, mesh & intricate boundaries",
    icon: Cpu,
  },
  {
    id: "u2net_human_seg",
    name: "People & Portraits",
    badge: "Portraits",
    desc: "Tuned specifically for human subjects & studio headshots",
    icon: UserCheck,
  },
  {
    id: "isnet-anime",
    name: "Anime & Illustrations",
    badge: "Artwork",
    desc: "Clean line-art extraction for characters, stickers & logos",
    icon: Palette,
  },
  {
    id: "u2net",
    name: "Fast Classic",
    badge: "Fastest",
    desc: "Lightweight standard U2-Net model for quick batch jobs",
    icon: Zap,
  },
]

interface BackgroundRemoverProps {
  initialFile?: File | null
  onClearInitialFile?: () => void
}

const BackgroundRemover: React.FC<BackgroundRemoverProps> = ({
  initialFile,
  onClearInitialFile,
}) => {
  const [files, setFiles] = useState<File[]>([])
  const [processedFiles, setProcessedFiles] = useState<ProcessedFile[]>([])

  useEffect(() => {
    if (initialFile) {
      setFiles([initialFile])
      setProcessedFiles([])
      onClearInitialFile?.()
    }
  }, [initialFile, onClearInitialFile])
  const [isProcessing, setIsProcessing] = useState(false)
  const [progress, setProgress] = useState(0)
  const [statusMessage, setStatusMessage] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [activePreviewIndex, setActivePreviewIndex] = useState(0)

  // Execution engine: 'browser' (100% private local WASM/WebGPU) or 'server' (BiRefNet/Alpha Matting)
  const [engineMode, setEngineMode] = useState<"browser" | "server">("browser")
  const [browserModel, setBrowserModel] = useState<"isnet" | "isnet_fp16" | "isnet_quint8">("isnet_fp16")

  // Server AI & Edge Refinement Settings
  const [selectedModel, setSelectedModel] = useState<string>("isnet-general-use")
  const [postProcessMask, setPostProcessMask] = useState<boolean>(true)
  const [alphaMatting, setAlphaMatting] = useState<boolean>(false)
  const [fgThreshold, setFgThreshold] = useState<number>(240)
  const [bgThreshold, setBgThreshold] = useState<number>(10)
  const [erodeSize, setErodeSize] = useState<number>(10)

  // Result view mode: 'compare' (Before/After slider) or 'refine' (Erase/Restore brush)
  const [viewMode, setViewMode] = useState<"compare" | "refine">("compare")

  // Create stable object URLs for uploaded files so re-renders don't leak or flicker
  const fileObjectUrls = useMemo(() => {
    return files.map((file) => URL.createObjectURL(file))
  }, [files])

  useEffect(() => {
    return () => {
      fileObjectUrls.forEach((url) => URL.revokeObjectURL(url))
    }
  }, [fileObjectUrls])

  // Cleanup any local blob URLs produced by browser mode
  useEffect(() => {
    return () => {
      processedFiles.forEach((pf) => {
        if (pf.isLocalBlob && pf.url.startsWith("blob:")) {
          URL.revokeObjectURL(pf.url)
        }
      })
    }
  }, [processedFiles])

  const handleRemoveBackground = async () => {
    if (files.length === 0) return
    setIsProcessing(true)
    setProgress(0)
    setError(null)

    try {
      if (engineMode === "browser") {
        setStatusMessage("Loading local AI segmentation model in browser...")
        const { removeBackground } = await import("@imgly/background-removal")
        const results: ProcessedFile[] = []

        for (let i = 0; i < files.length; i++) {
          const file = files[i]
          const blob = await removeBackground(file, {
            model: browserModel,
            output: { format: "image/png" },
            progress: (key: string, current: number, total: number) => {
              if (total > 0) {
                const fileFrac = current / total
                const overall = Math.round(((i + fileFrac) / files.length) * 100)
                setProgress(Math.min(99, Math.max(5, overall)))
                if (key.includes("fetch")) {
                  setStatusMessage(`Caching local AI model (${Math.round(fileFrac * 100)}%)...`)
                } else {
                  setStatusMessage(
                    `Removing background locally (${i + 1}/${files.length})...`
                  )
                }
              }
            },
          })

          const blobUrl = URL.createObjectURL(blob)
          const stem = file.name.replace(/\.[^.]+$/, "") || "image"
          results.push({
            filename: `nobg_${stem}.png`,
            url: blobUrl,
            preview_url: blobUrl,
            model: browserModel,
            isLocalBlob: true,
          })
          setProgress(Math.round(((i + 1) / files.length) * 100))
        }

        setProcessedFiles(results)
        setActivePreviewIndex(0)
        confetti({ particleCount: 80, spread: 70, origin: { y: 0.6 } })
      } else {
        setStatusMessage(
          `Running ${SERVER_MODELS.find((m) => m.id === selectedModel)?.name} on local server...`
        )
        const formData = new FormData()
        files.forEach((file) => {
          formData.append("files", file)
        })
        formData.append("model", selectedModel)
        formData.append("post_process_mask", String(postProcessMask))
        formData.append("alpha_matting", String(alphaMatting))
        formData.append("alpha_matting_foreground_threshold", String(fgThreshold))
        formData.append("alpha_matting_background_threshold", String(bgThreshold))
        formData.append("alpha_matting_erode_size", String(erodeSize))

        const res = await axios.post(`${API_URL}/api/remove-background`, formData, {
          onUploadProgress: (progressEvent) => {
            if (progressEvent.total) {
              const percentCompleted = Math.round(
                (progressEvent.loaded * 100) / progressEvent.total
              )
              setProgress(percentCompleted)
            }
          },
        })

        if (res.data?.files) {
          setProcessedFiles(res.data.files)
          setActivePreviewIndex(0)
          confetti({ particleCount: 80, spread: 70, origin: { y: 0.6 } })
        }
      }
    } catch (err) {
      console.error("Background removal error:", err)
      setError(
        err instanceof Error
          ? err.message
          : "Background removal failed. Try switching models or engine mode."
      )
    } finally {
      setIsProcessing(false)
    }
  }

  const downloadFile = (url: string, filename: string) => {
    const link = document.createElement("a")
    link.href =
      url.startsWith("data:") || url.startsWith("blob:")
        ? url
        : `${API_URL}${url}`
    link.download = filename
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }

  const activeProcessed = processedFiles[activePreviewIndex]
  const activePreviewUrl = activeProcessed
    ? activeProcessed.isLocalBlob
      ? activeProcessed.url
      : `${API_URL}${activeProcessed.preview_url || `${activeProcessed.url}?preview=true`}`
    : ""

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      {/* Upload & AI Engine Configuration Card */}
      <Card className="border-purple-500/25 shadow-xl">
        <CardContent className="p-6 sm:p-8 space-y-6">
          {/* Privacy Status + Processing Engine Toggle */}
          <div className="space-y-3">
            <PrivacyBadge
              mode={engineMode === "browser" ? "local" : "server"}
              label={
                engineMode === "browser"
                  ? "100% Private • Processed Locally in Your Browser"
                  : "Server Studio Mode • High-Precision ONNX Models"
              }
              detail={
                engineMode === "browser"
                  ? "Images never leave your device • Brush Studio also runs locally"
                  : "Unlocks BiRefNet Ultra HD, Portrait/Anime presets & Hair Alpha Matting"
              }
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setEngineMode("browser")}
                className={cn(
                  "p-3 rounded-xl border text-left transition-all flex items-center gap-3",
                  engineMode === "browser"
                    ? "bg-emerald-600 text-white border-emerald-600 shadow-lg shadow-emerald-600/20"
                    : "bg-zinc-50 dark:bg-zinc-800/60 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700 hover:border-emerald-400"
                )}
              >
                <ShieldCheck className="w-5 h-5 shrink-0" />
                <div>
                  <span className="text-xs font-bold block">
                    In-Browser Private AI (Recommended)
                  </span>
                  <span
                    className={cn(
                      "text-[11px]",
                      engineMode === "browser" ? "text-emerald-100" : "text-zinc-500"
                    )}
                  >
                    100% client-side ONNX WASM/WebGPU • Zero uploads
                  </span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setEngineMode("server")}
                className={cn(
                  "p-3 rounded-xl border text-left transition-all flex items-center gap-3",
                  engineMode === "server"
                    ? "bg-purple-600 text-white border-purple-600 shadow-lg shadow-purple-600/20"
                    : "bg-zinc-50 dark:bg-zinc-800/60 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700 hover:border-purple-400"
                )}
              >
                <Server className="w-5 h-5 shrink-0" />
                <div>
                  <span className="text-xs font-bold block">
                    Server Studio AI (BiRefNet & Hair Matting)
                  </span>
                  <span
                    className={cn(
                      "text-[11px]",
                      engineMode === "server" ? "text-purple-100" : "text-zinc-500"
                    )}
                  >
                    Extra specialist models on your self-hosted backend
                  </span>
                </div>
              </button>
            </div>
          </div>

          <FileUpload
            files={files}
            onChange={(newFiles) => {
              setFiles(newFiles)
              setError(null)
            }}
            onRemove={(idx) => {
              setFiles((prev) => prev.filter((_, i) => i !== idx))
              setProcessedFiles([])
            }}
            accept={{ "image/*": [".png", ".jpg", ".jpeg", ".webp"] }}
            title="Upload Images for AI Background Removal"
            description="Supports PNG, JPG, JPEG, and WebP (up to 20 files at once)"
          />

          {/* AI Model Selector */}
          {engineMode === "browser" ? (
            <div className="space-y-3 pt-2 border-t border-zinc-200/60 dark:border-zinc-800/60">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-zinc-600 dark:text-zinc-400 uppercase tracking-wider flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-emerald-500" />
                  Local Browser AI Model
                </label>
                <span className="text-[11px] text-zinc-500">
                  Cached in browser after first run
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {BROWSER_MODELS.map((m) => {
                  const Icon = m.icon
                  const isSelected = browserModel === m.id
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setBrowserModel(m.id)}
                      className={cn(
                        "p-3 rounded-xl border text-left transition-all flex flex-col justify-between gap-1.5",
                        isSelected
                          ? "bg-emerald-600 text-white border-emerald-600 shadow-lg shadow-emerald-500/25 scale-[1.01]"
                          : "bg-zinc-50 dark:bg-zinc-800/60 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700 hover:border-emerald-400"
                      )}
                    >
                      <div className="flex items-center justify-between gap-2 w-full">
                        <span className="text-xs font-bold flex items-center gap-1.5">
                          <Icon className="w-3.5 h-3.5 shrink-0" />
                          {m.name}
                        </span>
                        <span
                          className={cn(
                            "text-[10px] px-1.5 py-0.5 rounded-full font-semibold shrink-0",
                            isSelected
                              ? "bg-white/20 text-white"
                              : "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                          )}
                        >
                          {m.badge}
                        </span>
                      </div>
                      <p
                        className={cn(
                          "text-[11px] leading-snug",
                          isSelected ? "text-emerald-100" : "text-zinc-500 dark:text-zinc-400"
                        )}
                      >
                        {m.desc}
                      </p>
                    </button>
                  )
                })}
              </div>
            </div>
          ) : (
            <>
              <div className="space-y-3 pt-2 border-t border-zinc-200/60 dark:border-zinc-800/60">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-zinc-600 dark:text-zinc-400 uppercase tracking-wider flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-purple-500" />
                    Server Studio Model Preset
                  </label>
                  <span className="text-[11px] text-zinc-500">
                    Choose preset by subject type to prevent cutout mistakes
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {SERVER_MODELS.map((m) => {
                    const Icon = m.icon
                    const isSelected = selectedModel === m.id
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setSelectedModel(m.id)}
                        className={cn(
                          "p-3 rounded-xl border text-left transition-all flex flex-col justify-between gap-1.5",
                          isSelected
                            ? "bg-purple-600 text-white border-purple-600 shadow-lg shadow-purple-500/25 scale-[1.01]"
                            : "bg-zinc-50 dark:bg-zinc-800/60 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700 hover:border-purple-400"
                        )}
                      >
                        <div className="flex items-center justify-between gap-2 w-full">
                          <span className="text-xs font-bold flex items-center gap-1.5">
                            <Icon className="w-3.5 h-3.5 shrink-0" />
                            {m.name}
                          </span>
                          <span
                            className={cn(
                              "text-[10px] px-1.5 py-0.5 rounded-full font-semibold shrink-0",
                              isSelected
                                ? "bg-white/20 text-white"
                                : "bg-red-500/10 text-purple-600 dark:text-purple-400"
                            )}
                          >
                            {m.badge}
                          </span>
                        </div>
                        <p
                          className={cn(
                            "text-[11px] leading-snug",
                            isSelected ? "text-purple-100" : "text-zinc-500 dark:text-zinc-400"
                          )}
                        >
                          {m.desc}
                        </p>
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Edge Refinement & Hair Alpha Matting Controls */}
              <div className="space-y-4 pt-4 border-t border-zinc-200/60 dark:border-zinc-800/60">
                <div className="flex items-center gap-1.5 text-xs font-bold text-zinc-600 dark:text-zinc-400 uppercase tracking-wider">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-purple-500" />
                  Edge Refinement & Hair Detail
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="flex items-center justify-between p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200/80 dark:border-zinc-700/80">
                    <div className="pr-3">
                      <p className="text-xs font-bold text-zinc-800 dark:text-zinc-200">
                        Smooth Mask Boundaries
                      </p>
                      <p className="text-[11px] text-zinc-500">
                        Removes stray background speckles and jagged pixel steps
                      </p>
                    </div>
                    <Switch
                      checked={postProcessMask}
                      onCheckedChange={setPostProcessMask}
                    />
                  </div>

                  <div className="flex items-center justify-between p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200/80 dark:border-zinc-700/80">
                    <div className="pr-3">
                      <p className="text-xs font-bold text-zinc-800 dark:text-zinc-200">
                        Hair & Fur Alpha Matting
                      </p>
                      <p className="text-[11px] text-zinc-500">
                        Fine trimap edge matting for hair strands, fur & glass
                      </p>
                    </div>
                    <Switch
                      checked={alphaMatting}
                      onCheckedChange={setAlphaMatting}
                    />
                  </div>
                </div>

                {alphaMatting && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-4 rounded-xl bg-red-500/5 border border-purple-500/25">
                    <div className="space-y-2">
                      <div className="flex justify-between text-xs">
                        <span className="font-semibold text-zinc-700 dark:text-zinc-300">
                          Foreground Strictness
                        </span>
                        <span className="font-mono font-bold text-purple-600 dark:text-purple-400">
                          {fgThreshold}
                        </span>
                      </div>
                      <Slider
                        value={[fgThreshold]}
                        min={180}
                        max={254}
                        step={2}
                        onValueChange={(val) => setFgThreshold(val[0])}
                      />
                      <p className="text-[10px] text-zinc-500">
                        Higher keeps core subject solid (default 240)
                      </p>
                    </div>

                    <div className="space-y-2">
                      <div className="flex justify-between text-xs">
                        <span className="font-semibold text-zinc-700 dark:text-zinc-300">
                          Background Tolerance
                        </span>
                        <span className="font-mono font-bold text-purple-600 dark:text-purple-400">
                          {bgThreshold}
                        </span>
                      </div>
                      <Slider
                        value={[bgThreshold]}
                        min={1}
                        max={80}
                        step={1}
                        onValueChange={(val) => setBgThreshold(val[0])}
                      />
                      <p className="text-[10px] text-zinc-500">
                        Higher strips more faint background halo (default 10)
                      </p>
                    </div>

                    <div className="space-y-2">
                      <div className="flex justify-between text-xs">
                        <span className="font-semibold text-zinc-700 dark:text-zinc-300">
                          Edge Feather Width
                        </span>
                        <span className="font-mono font-bold text-purple-600 dark:text-purple-400">
                          {erodeSize}px
                        </span>
                      </div>
                      <Slider
                        value={[erodeSize]}
                        min={1}
                        max={30}
                        step={1}
                        onValueChange={(val) => setErodeSize(val[0])}
                      />
                      <p className="text-[10px] text-zinc-500">
                        Trimap erosion radius along hair edges (default 10px)
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}

          {error && (
            <div className="flex items-center gap-2 p-3 rounded-xl bg-red-500/10 border border-red-500/25 text-xs font-semibold text-red-600 dark:text-red-400">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-zinc-200/60 dark:border-zinc-800/60">
            <div className="flex items-center gap-2 text-xs text-zinc-500">
              <Sparkles className="w-4 h-4 text-purple-500" />
              <span>
                Engine:{" "}
                <strong className="text-zinc-700 dark:text-zinc-300">
                  {engineMode === "browser"
                    ? BROWSER_MODELS.find((m) => m.id === browserModel)?.name
                    : SERVER_MODELS.find((m) => m.id === selectedModel)?.name}
                </strong>{" "}
                • Interactive Erase/Restore Brush Included
              </span>
            </div>

            <div className="flex items-center gap-3">
              {files.length > 0 && (
                <Button
                  variant="outline"
                  onClick={() => {
                    setFiles([])
                    setProcessedFiles([])
                    setError(null)
                  }}
                  className="gap-1.5 text-xs text-zinc-600 dark:text-zinc-400"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Clear All
                </Button>
              )}

              <Button
                onClick={handleRemoveBackground}
                disabled={files.length === 0 || isProcessing}
                variant="gradient"
                className="font-bold gap-2"
                size="lg"
              >
                {isProcessing ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    Processing {files.length}{" "}
                    {files.length === 1 ? "Image" : "Images"}...
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    Remove Background ({files.length})
                  </>
                )}
              </Button>
            </div>
          </div>

          {isProcessing && (
            <div className="space-y-2 pt-2">
              <div className="flex justify-between text-xs font-semibold text-zinc-500">
                <span>{statusMessage || "Running AI segmentation..."}</span>
                <span>{progress}%</span>
              </div>
              <Progress value={progress} />
            </div>
          )}
        </CardContent>
      </Card>

      {/* Interactive Result Studio: Before/After Slider + Erase/Restore Brush */}
      {processedFiles.length > 0 &&
        files[activePreviewIndex] &&
        activeProcessed && (
          <Card className="border-purple-500/35 overflow-hidden shadow-2xl">
            <CardContent className="p-6 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h3 className="text-lg font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                    <CheckCircle2 className="w-5 h-5 text-emerald-500" />
                    Cutout Studio & Manual Touch-Up
                  </h3>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    {viewMode === "compare"
                      ? "Drag the slider handle to compare before & after, or switch to Erase / Restore Brush to fix mistakes"
                      : "Use Erase / Restore brushes to manually touch up any areas the AI missed"}
                  </p>
                </div>

                {/* Mode Switcher Tabs + Quick Download */}
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex rounded-xl p-1 bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700">
                    <button
                      type="button"
                      onClick={() => setViewMode("compare")}
                      className={cn(
                        "flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all",
                        viewMode === "compare"
                          ? "bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-sm"
                          : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200"
                      )}
                    >
                      <SplitSquareHorizontal className="w-3.5 h-3.5 text-purple-500" />
                      Before / After
                    </button>

                    <button
                      type="button"
                      onClick={() => setViewMode("refine")}
                      className={cn(
                        "flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all",
                        viewMode === "refine"
                          ? "bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 shadow-sm"
                          : "text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200"
                      )}
                    >
                      <Paintbrush className="w-3.5 h-3.5 text-emerald-500" />
                      Erase / Restore Brush
                    </button>
                  </div>

                  {viewMode === "compare" && (
                    <Button
                      onClick={() =>
                        downloadFile(
                          activeProcessed.url,
                          activeProcessed.filename
                        )
                      }
                      className="gap-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-lg shadow-emerald-600/20"
                    >
                      <Download className="w-4 h-4" />
                      Download Cutout (PNG)
                    </Button>
                  )}
                </div>
              </div>

              {viewMode === "compare" ? (
                <ImageComparisonSlider
                  originalImage={fileObjectUrls[activePreviewIndex]}
                  processedImage={activePreviewUrl}
                />
              ) : (
                <BrushRefineEditor
                  originalImage={fileObjectUrls[activePreviewIndex]}
                  processedImage={activePreviewUrl}
                  filename={activeProcessed.filename}
                  onExport={(dataUrl, fname) => downloadFile(dataUrl, fname)}
                />
              )}

              {/* Thumbnail selector for batch cutouts */}
              {processedFiles.length > 1 && (
                <div className="space-y-2 pt-2">
                  <p className="text-xs font-bold text-zinc-600 dark:text-zinc-400">
                    Select image to inspect or refine ({activePreviewIndex + 1} of{" "}
                    {processedFiles.length}):
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {processedFiles.map((proc, idx) => {
                      const thumbUrl = proc.isLocalBlob
                        ? proc.url
                        : `${API_URL}${proc.preview_url || `${proc.url}?preview=true`}`
                      return (
                        <button
                          key={proc.filename}
                          type="button"
                          onClick={() => setActivePreviewIndex(idx)}
                          className={cn(
                            "relative w-16 h-16 rounded-xl overflow-hidden border-2 transition-all",
                            activePreviewIndex === idx
                              ? "border-purple-500 scale-105 shadow-md"
                              : "border-zinc-200 dark:border-zinc-700 opacity-60 hover:opacity-100"
                          )}
                        >
                          <img
                            src={thumbUrl}
                            alt={proc.filename}
                            className="w-full h-full object-cover bg-checkerboard"
                          />
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        )}
    </div>
  )
}

export default BackgroundRemover
