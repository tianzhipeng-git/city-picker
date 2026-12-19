import * as React from "react"
import { Slider as SliderPrimitive } from "radix-ui"

import { cn } from "@/lib/utils"

interface SliderProps extends React.ComponentProps<typeof SliderPrimitive.Root> {
  /** start: 高亮左侧 [min..val]; end: 高亮右侧 [val..max]; none: 未启用态不高亮 */
  rangeMode?: "start" | "end" | "none"
  accentColor?: string
}

function Slider({
  className,
  defaultValue,
  value,
  min = 0,
  max = 100,
  rangeMode = "start",
  accentColor,
  ...props
}: SliderProps) {
  const _values = React.useMemo(
    () =>
      Array.isArray(value)
        ? value
        : Array.isArray(defaultValue)
          ? defaultValue
          : [min, max],
    [value, defaultValue, min, max]
  )

  const pct =
    max > min
      ? Math.max(0, Math.min(100, (((_values[0] ?? min) - min) / (max - min)) * 100))
      : 0

  return (
    <SliderPrimitive.Root
      data-slot="slider"
      defaultValue={defaultValue}
      value={value}
      min={min}
      max={max}
      className={cn(
        "relative flex w-full touch-none items-center py-1 select-none data-disabled:opacity-50 data-vertical:h-full data-vertical:min-h-40 data-vertical:w-auto data-vertical:flex-col",
        className
      )}
      {...props}
    >
      <SliderPrimitive.Track
        data-slot="slider-track"
        className="relative grow overflow-hidden rounded-full bg-border/80 data-horizontal:h-1.5 data-horizontal:w-full data-vertical:h-full data-vertical:w-1.5"
      >
        {rangeMode === "start" && (
          <SliderPrimitive.Range
            data-slot="slider-range"
            className="absolute bg-primary select-none data-horizontal:h-full data-vertical:w-full"
            style={accentColor ? { backgroundColor: accentColor } : undefined}
          />
        )}
        {rangeMode === "end" && (
          <span
            data-slot="slider-range-end"
            aria-hidden="true"
            className="absolute inset-y-0 right-0 bg-primary select-none"
            style={{
              left: `${pct}%`,
              ...(accentColor ? { backgroundColor: accentColor } : {}),
            }}
          />
        )}
      </SliderPrimitive.Track>
      {Array.from({ length: _values.length }, (_, index) => (
        <SliderPrimitive.Thumb
          data-slot="slider-thumb"
          key={index}
          className={cn(
            "relative block size-4 shrink-0 cursor-grab rounded-full border-2 bg-white shadow-sm ring-ring/40 transition-[transform,box-shadow,border-color] select-none after:absolute after:-inset-2 hover:scale-110 hover:ring-4 focus-visible:ring-4 focus-visible:outline-hidden active:scale-105 active:cursor-grabbing active:ring-4 disabled:pointer-events-none disabled:opacity-50",
            rangeMode === "none" ? "border-muted-foreground/55" : "border-primary"
          )}
          style={
            rangeMode !== "none" && accentColor
              ? { borderColor: accentColor }
              : undefined
          }
        />
      ))}
    </SliderPrimitive.Root>
  )
}

export { Slider }
