import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { Button } from "@/components/ui/button"
import type { CountyItem } from "@/lib/api"
import { fmtMetric, scoreColor } from "@/lib/metrics"

export default function CountyTable({
  items, total, page, pageSize, loading, onPageChange, onSelect,
}: {
  items: CountyItem[]
  total: number
  page: number
  pageSize: number
  loading: boolean
  onPageChange: (p: number) => void
  onSelect: (code: string) => void
}) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize))

  if (loading) {
    return (
      <div className="space-y-2">
        {Array.from({ length: 10 }).map((_, i) => (
          <Skeleton key={i} className="h-11 w-full" />
        ))}
      </div>
    )
  }

  if (!items.length) {
    return (
      <div className="text-center text-muted-foreground py-20">
        没有符合条件的县城，试着放宽筛选条件
      </div>
    )
  }

  return (
    <div>
      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10">#</TableHead>
              <TableHead>名称</TableHead>
              <TableHead className="hidden md:table-cell">归属</TableHead>
              <TableHead className="text-right">1月均温</TableHead>
              <TableHead className="text-right">7月均温</TableHead>
              <TableHead className="text-right hidden sm:table-cell">舒适天数</TableHead>
              <TableHead className="text-right hidden lg:table-cell">日照(h)</TableHead>
              <TableHead className="text-right hidden lg:table-cell">人口</TableHead>
              <TableHead className="text-right hidden xl:table-cell">人均GDP</TableHead>
              <TableHead className="text-right hidden xl:table-cell">连锁门店</TableHead>
              <TableHead className="text-right hidden xl:table-cell">医院</TableHead>
              <TableHead className="text-right">躺平指数</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((it, i) => (
              <TableRow
                key={it.code}
                className="cursor-pointer hover:bg-muted/50"
                onClick={() => onSelect(it.code)}
              >
                <TableCell className="text-muted-foreground">
                  {(page - 1) * pageSize + i + 1}
                </TableCell>
                <TableCell>
                  <div className="font-medium">{it.name}</div>
                  <div className="md:hidden text-xs text-muted-foreground">
                    {it.province_name} · {it.city_name}
                  </div>
                </TableCell>
                <TableCell className="hidden md:table-cell text-sm text-muted-foreground">
                  {it.province_name} {it.city_name}
                  <Badge variant="outline" className="ml-1.5 text-[10px]">{it.type}</Badge>
                </TableCell>
                <TableCell className="text-right tabular-nums">{fmtMetric("temp_jan", it.temp_jan)}°</TableCell>
                <TableCell className="text-right tabular-nums">{fmtMetric("temp_jul", it.temp_jul)}°</TableCell>
                <TableCell className="text-right tabular-nums hidden sm:table-cell">{fmtMetric("comfort_days", it.comfort_days)}</TableCell>
                <TableCell className="text-right tabular-nums hidden lg:table-cell">{fmtMetric("sunshine_hours", it.sunshine_hours)}</TableCell>
                <TableCell className="text-right tabular-nums hidden lg:table-cell">{fmtMetric("population", it.population)}</TableCell>
                <TableCell className="text-right tabular-nums hidden xl:table-cell">{fmtMetric("gdp_pc_city", it.gdp_pc_city)}</TableCell>
                <TableCell className="text-right tabular-nums hidden xl:table-cell">{fmtMetric("chain_stores", it.chain_stores)}</TableCell>
                <TableCell className="text-right tabular-nums hidden xl:table-cell">{fmtMetric("hospitals", it.hospitals)}</TableCell>
                <TableCell className="text-right">
                  <span
                    className="font-semibold tabular-nums"
                    style={{ color: scoreColor(it.weighted_index ?? it.lying_index) }}
                  >
                    {fmtMetric("weighted_index", it.weighted_index ?? it.lying_index)}
                  </span>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <div className="flex items-center justify-between mt-4">
        <div className="text-sm text-muted-foreground">
          共 {total.toLocaleString()} 个符合条件的县级单元
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline" size="sm" disabled={page <= 1}
            onClick={() => onPageChange(page - 1)}
          >上一页</Button>
          <span className="text-sm tabular-nums">{page} / {totalPages}</span>
          <Button
            variant="outline" size="sm" disabled={page >= totalPages}
            onClick={() => onPageChange(page + 1)}
          >下一页</Button>
        </div>
      </div>
    </div>
  )
}
