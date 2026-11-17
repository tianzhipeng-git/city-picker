import { Component, type ErrorInfo, type ReactNode } from "react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"

interface ErrorBoundaryProps {
  children: ReactNode
  inline?: boolean
  title?: string
  onReset?: () => void
}

interface ErrorBoundaryState {
  error: Error | null
}

function isChunkLoadFailure(err: Error | null): boolean {
  if (!err) return false
  const msg = err.message || ""
  return (
    msg.includes("Failed to fetch dynamically imported module") ||
    msg.includes("Importing a module script failed") ||
    msg.includes("error loading dynamically imported module")
  )
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { error: null }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error }
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("[ErrorBoundary]", error, info.componentStack)
  }

  private handleReset = () => {
    this.setState({ error: null })
    this.props.onReset?.()
  }

  override render() {
    const { error } = this.state
    if (!error) return this.props.children

    const chunkError = isChunkLoadFailure(error)
    const heading = this.props.title || (chunkError ? "模块资源加载失败" : "视图渲染出现异常")
    const detail = chunkError
      ? "网络波动或站点刚刚完成版本更新，请重试或刷新页面获取最新资源。"
      : error.message || "局部组件发生未预期错误，你可以尝试重新加载。"

    if (this.props.inline) {
      return (
        <Alert variant="destructive" className="my-4">
          <AlertTitle>{heading}</AlertTitle>
          <AlertDescription className="flex flex-col gap-3">
            <span>{detail}</span>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={this.handleReset}>
                重试加载
              </Button>
              {chunkError && (
                <Button size="sm" variant="secondary" onClick={() => window.location.reload()}>
                  刷新页面
                </Button>
              )}
            </div>
          </AlertDescription>
        </Alert>
      )
    }

    return (
      <div className="min-h-dvh flex items-center justify-center p-6 bg-background text-foreground">
        <div className="max-w-md w-full rounded-2xl border bg-card p-6 shadow-sm flex flex-col gap-4">
          <div>
            <p className="eyebrow">SYSTEM RECOVERY</p>
            <h1 className="text-lg font-semibold">{heading}</h1>
            <p className="text-sm text-muted-foreground mt-2 leading-6">{detail}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={this.handleReset}>
              尝试恢复
            </Button>
            <Button size="sm" variant="outline" onClick={() => window.location.reload()}>
              刷新页面
            </Button>
          </div>
        </div>
      </div>
    )
  }
}
