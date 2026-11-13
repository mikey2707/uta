import React, { useEffect, useRef, useState, useCallback } from "react"
import {
  Eraser,
  Paintbrush,
  Undo2,
  Redo2,
  RotateCcw,
  ZoomIn,
  ZoomOut,
  Eye,
  EyeOff,
  Download,
  Move,
  Sparkles,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Slider } from "@/components/ui/slider"
import { Switch } from "@/components/ui/switch"
import { cn } from "@/lib/utils"

export type BrushToolMode = "erase" | "restore" | "pan"

export interface BrushRefineEditorProps {
  originalImage: string
  processedImage: string
  filename: string
  onExport?: (dataUrl: string, filename: string) => void
}

const BACKDROP_PRESETS = [
  { id: "checkerboard", label: "Transparent", color: null },
  { id: "white", label: "White", color: "#ffffff" },
  { id: "dark", label: "Dark", color: "#18181b" },
  { id: "green", label: "Green", color: "#22c55e" },
  { id: "blue", label: "Studio Blue", color: "#3b82f6" },
]

export const BrushRefineEditor: React.FC<BrushRefineEditorProps> = ({
  originalImage,
  processedImage,
  filename,
  onExport,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const origCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const stampCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const viewportRef = useRef<HTMLDivElement | null>(null)

  const [tool, setTool] = useState<BrushToolMode>("erase")
  const [brushSize, setBrushSize] = useState<number>(36)
  const [softEdge, setSoftEdge] = useState<boolean>(true)
  const [showGhostOriginal, setShowGhostOriginal] = useState<boolean>(false)
  const [zoom, setZoom] = useState<number>(1)
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 })

  const [backdropId, setBackdropId] = useState<string>("checkerboard")
  const [customColor, setCustomColor] = useState<string>("#f43f5e")
  const [bakeBackground, setBakeBackground] = useState<boolean>(false)

  const [isLoaded, setIsLoaded] = useState<boolean>(false)
  const [hasEdits, setHasEdits] = useState<boolean>(false)
  const [historyIndex, setHistoryIndex] = useState<number>(0)
  const [historyLength, setHistoryLength] = useState<number>(1)
  const historyRef = useRef<ImageData[]>([])

  const isDrawingRef = useRef<boolean>(false)
  const lastPtRef = useRef<{ x: number; y: number } | null>(null)
  const lastPanPtRef = useRef<{ x: number; y: number } | null>(null)

  const [cursorPos, setCursorPos] = useState<{
    x: number
    y: number
    visible: boolean
    displayRadius: number
  }>({ x: 0, y: 0, visible: false, displayRadius: 18 })

  // Load both original and processed cutout into full-resolution canvases
  useEffect(() => {
    let cancelled = false
    setIsLoaded(false)

    const origImg = new Image()
    const procImg = new Image()
    origImg.crossOrigin = "anonymous"
    procImg.crossOrigin = "anonymous"

    let loadedCount = 0
    const handleBothLoaded = () => {
      if (cancelled) return
      loadedCount += 1
      if (loadedCount < 2) return

      const w = procImg.naturalWidth || origImg.naturalWidth || 800
      const h = procImg.naturalHeight || origImg.naturalHeight || 600

      const mainCanvas = canvasRef.current
      if (!mainCanvas) return
      mainCanvas.width = w
      mainCanvas.height = h
      const mainCtx = mainCanvas.getContext("2d", { willReadFrequently: true })
      if (!mainCtx) return
      mainCtx.clearRect(0, 0, w, h)
      mainCtx.drawImage(procImg, 0, 0, w, h)

      const origCanvas = document.createElement("canvas")
      origCanvas.width = w
      origCanvas.height = h
      const origCtx = origCanvas.getContext("2d")
      if (origCtx) {
        origCtx.drawImage(origImg, 0, 0, w, h)
      }
      origCanvasRef.current = origCanvas

      if (!stampCanvasRef.current) {
        stampCanvasRef.current = document.createElement("canvas")
      }

      const initialSnapshot = mainCtx.getImageData(0, 0, w, h)
      historyRef.current = [initialSnapshot]
      setHistoryIndex(0)
      setHistoryLength(1)
      setHasEdits(false)
      setZoom(1)
      setPan({ x: 0, y: 0 })
      setIsLoaded(true)
    }

    origImg.onload = handleBothLoaded
    procImg.onload = handleBothLoaded
    origImg.src = originalImage
    procImg.src = processedImage

    return () => {
      cancelled = true
    }
  }, [originalImage, processedImage])

  const pushHistory = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext("2d", { willReadFrequently: true })
    if (!ctx) return

    const snapshot = ctx.getImageData(0, 0, canvas.width, canvas.height)
    const sliced = historyRef.current.slice(0, historyIndex + 1)
    sliced.push(snapshot)
    if (sliced.length > 20) {
      sliced.shift()
    }
    historyRef.current = sliced
    const nextIdx = sliced.length - 1
    setHistoryIndex(nextIdx)
    setHistoryLength(sliced.length)
    setHasEdits(nextIdx > 0)
  }, [historyIndex])

  const handleUndo = useCallback(() => {
    if (historyIndex <= 0) return
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext("2d")
    if (!ctx) return
    const targetIdx = historyIndex - 1
    ctx.putImageData(historyRef.current[targetIdx], 0, 0)
    setHistoryIndex(targetIdx)
    setHasEdits(targetIdx > 0)
  }, [historyIndex])

  const handleRedo = useCallback(() => {
    if (historyIndex >= historyRef.current.length - 1) return
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext("2d")
    if (!ctx) return
    const targetIdx = historyIndex + 1
    ctx.putImageData(historyRef.current[targetIdx], 0, 0)
    setHistoryIndex(targetIdx)
    setHasEdits(targetIdx > 0)
  }, [historyIndex])

  const handleReset = useCallback(() => {
    if (historyRef.current.length === 0) return
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext("2d")
    if (!ctx) return
    const initial = historyRef.current[0]
    ctx.putImageData(initial, 0, 0)
    historyRef.current = [initial]
    setHistoryIndex(0)
    setHistoryLength(1)
    setHasEdits(false)
  }, [])

  // Keyboard shortcuts for Undo / Redo
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault()
        if (e.shiftKey) {
          handleRedo()
        } else {
          handleUndo()
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault()
        handleRedo()
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [handleUndo, handleRedo])

  // Convert client pointer coordinates into native canvas pixel coordinates
  const getCanvasPoint = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current
    if (!canvas) return null
    const rect = canvas.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0) return null
    const scaleX = canvas.width / rect.width
    const scaleY = canvas.height / rect.height
    return {
      x: (clientX - rect.left) * scaleX,
      y: (clientY - rect.top) * scaleY,
      scale: scaleX,
    }
  }

  // Paint a single circular dab at (cx, cy) in canvas coordinates
  const paintDab = (cx: number, cy: number, radiusCanvasPx: number) => {
    const canvas = canvasRef.current
    const origCanvas = origCanvasRef.current
    const stampCanvas = stampCanvasRef.current
    if (!canvas || !origCanvas || !stampCanvas) return
    const ctx = canvas.getContext("2d")
    if (!ctx) return

    const r = Math.max(1, radiusCanvasPx)

    if (tool === "erase") {
      ctx.save()
      ctx.globalCompositeOperation = "destination-out"
      if (softEdge) {
        const grad = ctx.createRadialGradient(cx, cy, r * 0.25, cx, cy, r)
        grad.addColorStop(0, "rgba(0,0,0,1)")
        grad.addColorStop(0.65, "rgba(0,0,0,0.85)")
        grad.addColorStop(1, "rgba(0,0,0,0)")
        ctx.fillStyle = grad
      } else {
        ctx.fillStyle = "rgba(0,0,0,1)"
      }
      ctx.beginPath()
      ctx.arc(cx, cy, r, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    } else if (tool === "restore") {
      const diameter = Math.ceil(r * 2) + 2
      if (stampCanvas.width !== diameter || stampCanvas.height !== diameter) {
        stampCanvas.width = diameter
        stampCanvas.height = diameter
      }
      const sCtx = stampCanvas.getContext("2d")
      if (!sCtx) return

      const half = diameter / 2
      sCtx.clearRect(0, 0, diameter, diameter)

      // 1. Draw brush alpha mask onto stampCanvas
      sCtx.globalCompositeOperation = "source-over"
      if (softEdge) {
        const grad = sCtx.createRadialGradient(half, half, r * 0.25, half, half, r)
        grad.addColorStop(0, "rgba(0,0,0,1)")
        grad.addColorStop(0.65, "rgba(0,0,0,0.85)")
        grad.addColorStop(1, "rgba(0,0,0,0)")
        sCtx.fillStyle = grad
      } else {
        sCtx.fillStyle = "rgba(0,0,0,1)"
      }
      sCtx.beginPath()
      sCtx.arc(half, half, r, 0, Math.PI * 2)
      sCtx.fill()

      // 2. Sample original image pixels into the mask
      sCtx.globalCompositeOperation = "source-in"
      const sx = cx - half
      const sy = cy - half
      sCtx.drawImage(origCanvas, sx, sy, diameter, diameter, 0, 0, diameter, diameter)

      // 3. Stamp onto main working canvas
      ctx.save()
      ctx.globalCompositeOperation = "source-over"
      ctx.drawImage(stampCanvas, sx, sy)
      ctx.restore()
    }
  }

  // Interpolate dabs along a stroke segment for smooth continuous brush lines
  const paintStrokeSegment = (
    from: { x: number; y: number },
    to: { x: number; y: number },
    scale: number
  ) => {
    const radiusCanvas = (brushSize / 2) * scale
    const dx = to.x - from.x
    const dy = to.y - from.y
    const dist = Math.hypot(dx, dy)
    const step = Math.max(1, radiusCanvas * 0.22)
    const steps = Math.ceil(dist / step)

    for (let i = 0; i <= steps; i++) {
      const t = steps === 0 ? 0 : i / steps
      paintDab(from.x + dx * t, from.y + dy * t, radiusCanvas)
    }
  }

  const updateCursorOverlay = (clientX: number, clientY: number, visible: boolean) => {
    const vp = viewportRef.current
    if (!vp) return
    const vpRect = vp.getBoundingClientRect()
    setCursorPos({
      x: clientX - vpRect.left,
      y: clientY - vpRect.top,
      visible,
      displayRadius: brushSize / 2,
    })
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isLoaded) return
    e.currentTarget.setPointerCapture(e.pointerId)

    if (tool === "pan" || e.button === 1) {
      isDrawingRef.current = true
      lastPanPtRef.current = { x: e.clientX, y: e.clientY }
      return
    }

    const pt = getCanvasPoint(e.clientX, e.clientY)
    if (!pt) return
    isDrawingRef.current = true
    lastPtRef.current = { x: pt.x, y: pt.y }
    paintDab(pt.x, pt.y, (brushSize / 2) * pt.scale)
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    updateCursorOverlay(e.clientX, e.clientY, true)
    if (!isDrawingRef.current) return

    if (tool === "pan" || lastPanPtRef.current) {
      if (lastPanPtRef.current) {
        const dx = e.clientX - lastPanPtRef.current.x
        const dy = e.clientY - lastPanPtRef.current.y
        lastPanPtRef.current = { x: e.clientX, y: e.clientY }
        setPan((prev) => ({ x: prev.x + dx, y: prev.y + dy }))
      }
      return
    }

    const pt = getCanvasPoint(e.clientX, e.clientY)
    if (!pt || !lastPtRef.current) return
    paintStrokeSegment(lastPtRef.current, { x: pt.x, y: pt.y }, pt.scale)
    lastPtRef.current = { x: pt.x, y: pt.y }
  }

  const handlePointerUp = () => {
    if (!isDrawingRef.current) return
    const wasPanning = Boolean(lastPanPtRef.current)
    isDrawingRef.current = false
    lastPtRef.current = null
    lastPanPtRef.current = null
    if (!wasPanning && (tool === "erase" || tool === "restore")) {
      pushHistory()
    }
  }

  const activeBackdropColor =
    backdropId === "custom"
      ? customColor
      : BACKDROP_PRESETS.find((b) => b.id === backdropId)?.color ?? null

  const handleDownloadEdited = () => {
    const canvas = canvasRef.current
    if (!canvas) return

    let exportCanvas = canvas
    if (bakeBackground && activeBackdropColor) {
      const merged = document.createElement("canvas")
      merged.width = canvas.width
      merged.height = canvas.height
      const mCtx = merged.getContext("2d")
      if (mCtx) {
        mCtx.fillStyle = activeBackdropColor
        mCtx.fillRect(0, 0, merged.width, merged.height)
        mCtx.drawImage(canvas, 0, 0)
        exportCanvas = merged
      }
    }

    const dataUrl = exportCanvas.toDataURL("image/png")
    if (onExport) {
      onExport(dataUrl, filename)
    } else {
      const link = document.createElement("a")
      link.href = dataUrl
      link.download = filename
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
    }
  }

  return (
    <div className="space-y-4">
      {/* Top Toolbar: Erase / Restore / Pan + Undo / Redo / Reset */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-zinc-100/80 dark:bg-zinc-900/80 border border-zinc-200 dark:border-zinc-800">
        {/* Mode Switcher */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setTool("erase")}
            className={cn(
              "flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-all",
              tool === "erase"
                ? "bg-red-600 text-white shadow-md shadow-red-600/25"
                : "bg-white dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-700"
            )}
          >
            <Eraser className="w-3.5 h-3.5" />
            Erase Background
          </button>

          <button
            type="button"
            onClick={() => {
              setTool("restore")
              setShowGhostOriginal(true)
            }}
            className={cn(
              "flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-all",
              tool === "restore"
                ? "bg-emerald-600 text-white shadow-md shadow-emerald-600/25"
                : "bg-white dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-700"
            )}
          >
            <Paintbrush className="w-3.5 h-3.5" />
            Restore Subject
          </button>

          <button
            type="button"
            onClick={() => setTool("pan")}
            className={cn(
              "flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold transition-all",
              tool === "pan"
                ? "bg-zinc-800 dark:bg-zinc-200 text-white dark:text-zinc-900 shadow-md"
                : "bg-white dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-700"
            )}
            title="Pan around zoomed canvas"
          >
            <Move className="w-3.5 h-3.5" />
            Pan
          </button>
        </div>

        {/* History & Zoom Controls */}
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleUndo}
            disabled={historyIndex <= 0}
            title="Undo (Ctrl+Z)"
            className="h-8 px-2.5 gap-1 text-xs"
          >
            <Undo2 className="w-3.5 h-3.5" />
            Undo
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleRedo}
            disabled={historyIndex >= historyLength - 1}
            title="Redo (Ctrl+Y)"
            className="h-8 px-2.5 gap-1 text-xs"
          >
            <Redo2 className="w-3.5 h-3.5" />
            Redo
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleReset}
            disabled={!hasEdits}
            title="Reset all brush changes"
            className="h-8 px-2.5 gap-1 text-xs"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </Button>

          <div className="h-5 w-px bg-zinc-300 dark:bg-zinc-700 mx-1" />

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setZoom((z) => {
                const next = Math.max(1, +(z - 0.5).toFixed(1))
                if (next === 1) setPan({ x: 0, y: 0 })
                return next
              })
            }}
            disabled={zoom <= 1}
            className="h-8 w-8 p-0"
            title="Zoom Out"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </Button>

          <button
            type="button"
            onClick={() => {
              setZoom(1)
              setPan({ x: 0, y: 0 })
            }}
            className="text-xs font-mono font-bold px-2 py-1 rounded bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700"
            title="Click to reset zoom to 100%"
          >
            {Math.round(zoom * 100)}%
          </button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setZoom((z) => Math.min(3, +(z + 0.5).toFixed(1)))}
            disabled={zoom >= 3}
            className="h-8 w-8 p-0"
            title="Zoom In"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </Button>
        </div>
      </div>

      {/* Brush Settings & Ghost Hint Row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900/50 border border-zinc-200/80 dark:border-zinc-800/80">
        {/* Brush Size */}
        <div className="space-y-2">
          <div className="flex justify-between items-center text-xs">
            <span className="font-bold text-zinc-700 dark:text-zinc-300">
              Brush Size
            </span>
            <span className="font-mono font-bold text-red-600 dark:text-red-400">
              {brushSize}px
            </span>
          </div>
          <Slider
            value={[brushSize]}
            min={5}
            max={140}
            step={1}
            onValueChange={(val) => setBrushSize(val[0])}
          />
        </div>

        {/* Soft Edge Toggle */}
        <div className="flex items-center justify-between sm:justify-center gap-3 text-xs border-t sm:border-t-0 sm:border-x border-zinc-200 dark:border-zinc-800 pt-2 sm:pt-0 sm:px-4">
          <div>
            <p className="font-bold text-zinc-700 dark:text-zinc-300">
              Soft Feathered Brush
            </p>
            <p className="text-[11px] text-zinc-500">
              Smooth natural edge blending
            </p>
          </div>
          <Switch checked={softEdge} onCheckedChange={setSoftEdge} />
        </div>

        {/* Show Original Ghost Hint */}
        <div className="flex items-center justify-between gap-3 text-xs border-t sm:border-t-0 border-zinc-200 dark:border-zinc-800 pt-2 sm:pt-0">
          <div>
            <p className="font-bold text-zinc-700 dark:text-zinc-300 flex items-center gap-1.5">
              {showGhostOriginal ? (
                <Eye className="w-3.5 h-3.5 text-emerald-500" />
              ) : (
                <EyeOff className="w-3.5 h-3.5 text-zinc-400" />
              )}
              Original Ghost Hint
            </p>
            <p className="text-[11px] text-zinc-500">
              See faint original photo behind cutout
            </p>
          </div>
          <Switch
            checked={showGhostOriginal}
            onCheckedChange={setShowGhostOriginal}
          />
        </div>
      </div>

      {/* Interactive Canvas Viewport */}
      <div
        ref={viewportRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={() =>
          setCursorPos((prev) => ({ ...prev, visible: false }))
        }
        className={cn(
          "relative w-full h-[400px] sm:h-[480px] overflow-hidden rounded-2xl border border-zinc-200 dark:border-zinc-800 shadow-xl select-none touch-none flex items-center justify-center",
          !activeBackdropColor && "bg-checkerboard",
          tool === "pan" ? "cursor-grab active:cursor-grabbing" : "cursor-none"
        )}
        style={
          activeBackdropColor ? { backgroundColor: activeBackdropColor } : undefined
        }
      >
        {/* Transform wrapper for Zoom & Pan */}
        <div
          className="relative w-full h-full flex items-center justify-center p-4"
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: "center center",
          }}
        >
          {/* Optional Ghost Original Image underneath for easy Restore / Erase reference */}
          {showGhostOriginal && (
            <img
              src={originalImage}
              alt="Original reference"
              className="absolute inset-0 w-full h-full object-contain p-4 opacity-30 pointer-events-none select-none"
            />
          )}

          {/* Editable Full-Res Cutout Canvas */}
          <canvas
            ref={canvasRef}
            className="max-w-full max-h-full object-contain pointer-events-none"
          />
        </div>

        {/* Custom Circular Brush Cursor */}
        {cursorPos.visible && tool !== "pan" && (
          <div
            className={cn(
              "pointer-events-none absolute rounded-full border-2 shadow-sm -translate-x-1/2 -translate-y-1/2 z-30",
              tool === "erase"
                ? "border-red-500 bg-red-500/15"
                : "border-emerald-500 bg-emerald-500/15"
            )}
            style={{
              left: `${cursorPos.x}px`,
              top: `${cursorPos.y}px`,
              width: `${cursorPos.displayRadius * 2}px`,
              height: `${cursorPos.displayRadius * 2}px`,
            }}
          />
        )}

        {/* Mode Badge in Corner */}
        <div className="absolute bottom-3 left-3 px-3 py-1 rounded-full bg-black/75 backdrop-blur-md text-white text-xs font-semibold flex items-center gap-1.5 pointer-events-none z-20">
          <Sparkles className="w-3.5 h-3.5 text-red-400" />
          {tool === "erase"
            ? "Erase Mode: Paint to remove unwanted areas"
            : tool === "restore"
            ? "Restore Mode: Paint to bring back original details"
            : "Pan Mode: Drag to move around canvas"}
        </div>
      </div>

      {/* Bottom Bar: Background Preview Swatches & Export */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900/50 border border-zinc-200/80 dark:border-zinc-800/80">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold text-zinc-600 dark:text-zinc-400 mr-1">
            Backdrop Preview:
          </span>
          {BACKDROP_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => setBackdropId(preset.id)}
              className={cn(
                "px-2.5 py-1 rounded-lg text-xs font-semibold border transition-all flex items-center gap-1.5",
                backdropId === preset.id
                  ? "border-red-600 bg-red-500/10 text-red-600 dark:text-red-400 shadow-sm"
                  : "border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400 hover:border-zinc-400"
              )}
            >
              <span
                className={cn(
                  "w-3.5 h-3.5 rounded-full border border-zinc-300 dark:border-zinc-600",
                  !preset.color && "bg-checkerboard"
                )}
                style={preset.color ? { backgroundColor: preset.color } : undefined}
              />
              {preset.label}
            </button>
          ))}

          {/* Custom color picker */}
          <label
            className={cn(
              "px-2.5 py-1 rounded-lg text-xs font-semibold border transition-all flex items-center gap-1.5 cursor-pointer",
              backdropId === "custom"
                ? "border-red-600 bg-red-500/10 text-red-600 dark:text-red-400"
                : "border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400"
            )}
          >
            <input
              type="color"
              value={customColor}
              onChange={(e) => {
                setCustomColor(e.target.value)
                setBackdropId("custom")
              }}
              className="w-4 h-4 rounded cursor-pointer border-0 bg-transparent p-0"
            />
            Custom
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {activeBackdropColor && (
            <label className="flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-400 cursor-pointer">
              <Switch
                checked={bakeBackground}
                onCheckedChange={setBakeBackground}
              />
              <span>Save with backdrop color</span>
            </label>
          )}

          <Button
            type="button"
            onClick={handleDownloadEdited}
            className="gap-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-lg shadow-emerald-600/20"
          >
            <Download className="w-4 h-4" />
            Download Refined Cutout (PNG)
          </Button>
        </div>
      </div>
    </div>
  )
}
