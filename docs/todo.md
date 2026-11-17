离线计算和线上服务拆分开
- 离线计算（numpy/sklearn）完全留在本地管道
- 线上改为纯静态的只读查询

基于Cloudflare生态部署, 最合适, 免费省资源的方案是什么?
- Hono + React SPA + D1 (后端一共不到1千行python代码, 其实完全可以换掉)
- Cloudflare Workers + Pages + D1
