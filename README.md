# 正念理疗工作室 · PT Studio

面向移动端设计的物理治疗（PT）正念康复跟练 PWA 应用，采用零构建原生 ES Modules 架构，可直接部署至 GitHub Pages 并离线添加到手机主屏幕使用。

## 目录结构

```
pt-studio/
├── index.html        # 语义化页面骨架与 PWA 元数据
├── manifest.json     # PWA 主屏幕清单
├── sw.js             # Service Worker 离线缓存
├── css/
│   ├── tokens.css    # 色板、圆角、阴影与动效变量
│   └── styles.css    # 移动端优先样式与呼吸光晕动效
└── js/
    ├── data.js       # 5 模块 10 动作 PT 处方、红线与降阶建议（修改处方仅需改此文件）
    ├── store.js      # localStorage 持久化、跨午夜自动重置、JSON 导入导出
    ├── audio.js      # Web Audio API 多音景冥想（颂钵/海风/微雨）+ 谐波提示音 + 语音引导
    ├── compiler.js   # 处方参数 -> 精确时间轴编译器与动态时长计算
    ├── player.js     # 抗漂移计时器、Wake Lock 自动续期、后台暂停保护、3-2-1 听觉倒数
    ├── views.js      # 今日跟练 / 28天热力图记录 / 处方设置视图与安全 HTML 转义
    └── app.js        # 事件委托与跨日监听主入口
```

## 使用 GitHub CLI 部署到 GitHub Pages

```bash
cd pt-studio
git init -b main
git add .
git commit -m "feat: modular PT Studio PWA"
gh repo create pt-studio --public --source=. --remote=origin --push
gh api -X POST repos/:owner/pt-studio/pages -f source[branch]=main -f source[path]=/
```
