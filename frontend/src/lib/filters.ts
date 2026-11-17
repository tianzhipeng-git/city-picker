export interface Filters {
  q: string
  province: string
  type: string
  ranges: Record<string, number | undefined>
  weights: { w_winter: number; w_summer: number; w_comfort: number; w_scale: number }
}
export const DEFAULT_WEIGHTS = { w_winter: 0.3, w_summer: 0.3, w_comfort: 0.25, w_scale: 0.15 }
export const emptyFilters = (): Filters => ({
  q: "",
  province: "",
  type: "",
  ranges: {},
  weights: { ...DEFAULT_WEIGHTS },
})
