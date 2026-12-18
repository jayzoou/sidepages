# 纯静态博客

在 SidePages 源码根目录完成 `npm ci` 后，运行 `npm run dev:blog` 可直接开发。

## 脱离源码仓库运行

准备 Node 22.22+ 和 npm 10。把本目录的 `src/`、`tsconfig.json`、`vite.config.ts` 复制到新的空目录。再把本地打包的 `sidepages-1.0.0.tgz` 放在新目录顶层。以下命令在该目录执行。已有源码仓库的用户可按[本地打包步骤](../../docs/zh-CN/guide.md#local)生成压缩包，或使用 `releases/1.0.0/` 中已通过验收的包。

```sh
npm init -y
npm pkg set type=module
npm install react@19.3.1 react-dom@19.3.1
npm install -D vite@8.4.4 typescript@5.9.3 @types/node@22.20.5 @vitejs/plugin-react@6.3.1 @types/react@19.2.7 @types/react-dom@19.2.0 ./sidepages-1.0.0.tgz
npx tsc --noEmit
npx vite build
npx vite preview
```

## 预览检查

打开 `/`，进入 `/blog/first-post/`，禁用 JS 验证正文和返回首页链接。未知文章 `/blog/missing/` 应返回 404。修改 `src/posts.json` 可增加条目，构建会重新生成首页和文章。无需安装 Router。生产部署时可参考本目录的 `nginx.conf`，注意修改文档根目录。
