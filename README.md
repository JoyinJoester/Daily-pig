# 🐷 猪猪牧场 · Daily Pig

一整套用 Canvas + Google Noto Emoji 拼出来的猪。没有图片素材文件，全是 base64 内嵌的 emoji 贴图和手绘的草地天空，双击 HTML 就能跑。

**在线预览**

| 页面 | 地址 |
| --- | --- |
| 猪猪牧场（沙盒） | https://joyinjoester.github.io/Daily-pig/ |
| 每日猪猪（看板） | https://joyinjoester.github.io/Daily-pig/daily-pig/ |
| Noto 小猪动作实验室 | https://joyinjoester.github.io/Daily-pig/showcase.html |

## 三个页面

### 🐖 猪猪牧场（`index.html`）

沙盒。投喂苹果、胡萝卜、小花、足球，摸头、召唤新猪，16 种动作全场一起表演。

### 📊 每日猪猪（`daily-pig/`）

读一个 GitHub 仓库的贡献数据，把每个 contributor 变成一头猪，commit 越多猪越大。输入框里填 `owner/repo` 拉别人的数据也行。

在这之上堆了一整套养成玩法：

- **食物与技能条**：地上周期性冒果子，猪自己走过去吃，吃满 3 个进入蓄力状态，顶牛必胜。
- **顶牛**：两头猪撞上就顶，输的晕眩、掉体力，赢的也震一下。
- **血条**：悬停显示信息卡（体力 / 技能），受击时头顶浮出细血条，掉的那截留白色残影慢慢追。体力归零不是死，是趴下躺 2.8 秒再满血爬起来。
- **必杀技**：贡献第一的猪攒满能量放「天降篮球」，cut-in 定格 → 抛物线下砸 → 命中翻倒，还会抖屏。
- **擂台单挑**：随机事件，一次只上两头猪，回合制蓄力对撞、闪避、格挡、暴击，观众分列两侧看戏。
- **随机事件**：巡游、集体滚泥、开饭、跳舞、礼物、新猪加入等。

### 🧪 动作实验室（`showcase.html`）

把 25 种动作、8 种表情、双猪对战单独拆出来当技术演示，方便对比每个动作的帧动画。

## 本地运行

直接双击 `index.html` 就能开（素材全部内嵌，不吃跨域）。想走 http 也行：

```bash
python -m http.server 8080
# 然后打开 http://localhost:8080/
```

## 目录

```
index.html            猪猪牧场
showcase.html / .js   动作实验室
game.js / styles.css  牧场逻辑与样式
daily-pig/            每日猪猪（自带一份 assets，可独立部署）
assets/               Noto Emoji 图集与场景贴图（base64）
_dev/                 素材生成与截图验收脚本（Node + CDP）
```

## 实现要点

- 猪的 16 帧动画从 Noto Emoji 的 lottie 逐帧截成 8×2 图集，运行时按 `ctx.drawImage` 播放。
- 场景里的太阳、云、树、花、雨云、苹果同样是 Noto 贴图；彩虹因为贴图会被正方形裁边，改成手绘弧线。
- `file://` 下 `<img>` 不能跨目录，所以贴图统一转成 base64 塞进 `marks.js` / `scenery.js`，暴露 `draw/drawOn` 接口。
- `_dev/build-scenery.mjs` 负责生成贴图，`_dev/sync-assets.mjs` 把素材同步进 `daily-pig/assets/`，`clip.mjs` / `probe.mjs` / `diag.mjs` 用无头 Chrome 做截图验收和控制台巡检。

## 素材来源

- [Google Noto Emoji](https://github.com/googlefonts/noto-emoji)（Apache-2.0）
- lottie-web（MIT）

GitHub 贡献数据来自公开 API，匿名限流 60 次/小时，超限会回退到示例数据。
