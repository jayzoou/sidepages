# React Router 混合站

在 SidePages 源码根目录完成 `npm ci` 后，运行 `npm run dev` 可直接开发。

## 脱离源码仓库运行

准备 Node 22.22+ 和 npm 10。把本目录的 `src/`、`tsconfig.json`、`vite.config.ts` 以及 `index.html` 复制到新的空目录。在新目录中执行以下命令。

```sh
npm init -y
npm pkg set type=module
npm install react@19.3.1 react-dom@19.3.1 react-router-dom@7.18.8
npm install -D vite@8.4.4 typescript@5.9.3 @types/node@22.20.5 @vitejs/plugin-react@6.3.1 @types/react@19.2.7 @types/react-dom@19.2.0 sidepages
npx tsc --noEmit
npx vite build
npx vite preview
```

## 预览检查

打开 `/dashboard`，点击计数再刷新，计数应保留。应用设置使用 Router 懒加载。进入 `/help/` 后可关闭 JS 阅读，未知帮助路径返回 404。重新启用 JS 并进入 `/calculator/`，点击“增加一人”后费用从 ¥60 变为 ¥80。部署到 `/site/` 时，构建和预览均传 `--base /site/`，访问地址也加上此前缀。
