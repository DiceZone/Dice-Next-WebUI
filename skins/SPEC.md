# 皮肤规范（格式 1）

一份皮肤只有数据：颜色、每个零件的外观，以及可选的图片。WebUI 与 App 读取同一份
`skin.json`，各自绘制。皮肤可以更换登录页与载入画面的外观，也可以加上动效；不能包含脚本或外部网址，
`skin.json` 也不能改变页面布局与功能。

```text
my-skin/
├── skin.json
├── images/        可选，png / webp / jpg
└── web.css        可选，只有 WebUI 使用，见“附加样式表”
```

## 制作与分享

- 在 WebUI 的“WebUI 设置 › 界面皮肤”中选择“新建皮肤”，或从内置皮肤的菜单选择“以此为基础新建”，即可打开皮肤编辑器。
  编辑器的预览可以点选元件，改动在保存后才用于面板；“代码”里可以直接修改 `skin.json`。
- 导出得到一个 zip 文件，内容就是上面的文件夹。WebUI 与 App（系统设置 › 界面设置 › 导入皮肤）都可以导入，也接受单独的 `skin.json`。
- 导入的皮肤保存在当前浏览器或当前设备，不会上传到核心。`id` 相同时会替换原有的皮肤。
- 上限：zip 文件 8 MB，`skin.json` 256 KB，`web.css` 64 KB，图片单张 1 MB、合计 3 MB、最多 64 张、边长不超过 4096 像素。
  图片放在 `images/` 下，文件名只能使用英文字母、数字、点、下划线与连字符。

内置皮肤放在本目录下，每套一个文件夹：`industrial`（工业）、`outland`（旷野）、`street`（街头，只有深色）、`tactical`（战术）、`terminal`（终端），都可以作为示例。

## 基本信息

| 字段 | 说明 |
| --- | --- |
| `format` | 固定为 `1` |
| `id` | 2–48 个小写字母、数字或连字符 |
| `name` | 名称。可以是一段文字，也可以按 `zh-Hans`、`zh-Hant`、`en`、`ja` 分别填写 |
| `description`、`version`、`author` | 可选 |
| `colors` | 配色，见下 |
| `parts` | 零件外观，见下。没有列出的零件只套用配色 |

## 配色

`colors.light` 与 `colors.dark` 各是一组颜色，格式为 `#RRGGBB` 或 `#RRGGBBAA`。只提供其中一组时，
面板会固定在该明暗模式：切换按钮停用，点按时说明原因。没有填写的颜色使用面板默认值。

| 名称 | 用途 |
| --- | --- |
| `background`、`foreground` | 页面底色与文字 |
| `card`、`cardForeground` | 卡片与弹窗 |
| `popover`、`popoverForeground` | 菜单、下拉框与提示 |
| `sidebar` | 侧边栏 |
| `primary`、`primaryForeground` | 强调色，以及放在强调色上的文字 |
| `primaryText` | 用作文字和图标的强调色，默认与 `primary` 相同。强调色很浅时需要另选一个较深的颜色，例如亮黄色的文字在白底上无法辨认 |
| `secondary`、`muted`、`accent` 及对应的 `…Foreground` | 次要按钮、弱化区域、悬停区域 |
| `destructive`、`destructiveForeground` | 危险操作 |
| `border`、`input`、`ring` | 分隔线、输入框外框、键盘焦点框 |
| `success`、`warning`、`info` | 状态色 |
| `loadLow`、`loadMedium`、`loadHigh` | 处理器、内存与硬盘占用的三档颜色：正常、偏高、过高。默认依次取自 `success`、`warning`、`destructive` |
| `chart1`、`chart2`、`chart3` | 折线图各条线的颜色，默认依次取自 `primaryText`、`info`、`warning` |

三档占用颜色应当一眼可以分清，不要使用相近的颜色。折线较细，浅色模式下应使用比进度条略深的颜色。

## 零件里的颜色

除了直接写颜色，还可以引用配色，并给明暗模式分别指定：

```json
"#FFE600"                                  固定颜色
"$primary"                                 引用配色
"$foreground/40"                           引用配色，不透明度 40%
{ "light": "#141414", "dark": "$primary" } 分别指定
```

## 零件

| 零件 | 对应元件 | 可用状态 |
| --- | --- | --- |
| `page`、`sidebar` | 页面底、侧边栏 | – |
| `topbar` | 顶栏 | scrolled |
| `nav.item` | 导航项 | hover selected pressed focus |
| `page.header` | 页首：页面标题与说明所在的区域，不含右侧按钮 | – |
| `page.title`、`section.title` | 页面标题、卡片标题 | – |
| `card` | 卡片 | – |
| `row` | App 的设置行与列表行 | hover pressed |
| `button.primary` `.secondary` `.outline` `.ghost` `.destructive` | 五种按钮 | hover pressed focus disabled |
| `input` | 输入框、多行输入框、下拉框 | hover focus disabled |
| `switch`、`switch.thumb` | 开关的轨道与滑块 | selected focus disabled |
| `checkbox` | 复选框 | hover selected focus disabled |
| `tabs`、`tabs.item` | 选项卡的底与各项 | hover selected focus disabled |
| `badge.neutral` `.primary` `.success` `.warning` `.danger` `.info` | 标签 | – |
| `dialog`、`menu`、`menu.item`、`tooltip`、`toast` | 弹窗、菜单、菜单项、提示、通知 | `menu.item`：hover selected disabled |
| `progress`、`progress.bar` | 进度条的底与进度 | – |
| `scrollbar` | 滚动条的滑块 | hover |
| `loading` | 载入动画 | – |
| `login`、`login.card` | 登录页的底、登录卡片 | – |
| `table.header`、`table.row` | 表头与表格行（仅 WebUI） | `table.row`：hover selected |

`button` 与 `badge` 可以单独填写，作为同组零件的共用内容；`button.primary` 里写了的内容优先。
`login.card` 没有填写的内容取自 `card`。没有填写 `login` 时，登录页使用面板默认的底，只套用配色与卡片外观。

状态写在 `states` 里，只需填写与平时不同的部分：

```json
"button.primary": {
  "fill": "$primary",
  "states": { "hover": { "fill": "#141414", "text": "$primary" } }
}
```

同时处于多个状态时，按 hover → selected → pressed → focus → disabled 的顺序，以靠后的为准。

`scrolled` 是页面向下滚动后的顶栏。设置后，页面内容会从顶栏下方经过；底色写成半透明并加上 `blur`，就能透出下方的内容：

```json
"topbar": { "states": { "scrolled": { "fill": "$card/58", "blur": 12 } } }
```

停止特效后，顶栏保持平时的样子。App 只使用平时的样子。

页面已经用颜色表达含义的元件（例如红色的删除按钮）保留原有颜色，只套用外形。

## 可以更改的内容

| 名称 | 写法 | 说明 |
| --- | --- | --- |
| `fill` | 颜色，或 `{ "from", "to", "angle" }` | 底色或渐变。`angle` 为 0–360，默认 180（自上而下）。`null` 为无底色 |
| `text` | 颜色 | 文字与图标 |
| `border` | `{ "color", "width" }` | 外框，粗细 0.5–4。`null` 为无外框。不影响元件尺寸 |
| `shape` | `{ "style", "size" }` | 外形：`round` 圆角、`cut` 切角、`pill` 胶囊。`size` 为 0–32，或依次填写左上、右上、右下、左下四个值 |
| `image` | `{ "src", "slice", "scale" }` | 九宫格贴图，替代外框。`slice` 依次为上、右、下、左保留不拉伸的像素；`scale` 为图片倍率，默认 1 |
| `texture` | `{ "kind", "color", "size" }` | 底纹，见下；或 `{ "kind": "image", "src", "scale" }` 平铺图片 |
| `marks` | 最多 8 个 | 色条、角标、角框与装饰文字，见下 |
| `shadow` | `{ "color", "x", "y", "blur" }` | 阴影。`null` 为无阴影。切角零件不绘制阴影 |
| `font` | `{ "weight", "spacing", "upper", "italic" }` | 字重 400–800、字间距 0–0.2（相对字号）、是否转为大写、是否倾斜 |
| `pad` | 数值或上、右、下、左四个值 | 标题的内边距 0–24，给色条留出位置 |
| `effects` | 最多三种，每种一个 | 动态背景，见“动效”。`null` 为没有 |
| `motion` | `{ "kind", "color" }` | 元件的动效，见“动效”。`null` 为没有 |
| `place` | `left`、`center` 或 `right` | 登录卡片的位置，默认居中。窗口宽度不足 960 时一律居中 |
| `blur` | 数值 | 顶栏下方内容的模糊程度 0–32，单位为像素。底色半透明时可见 |
| `thickness` | 数值 | 进度条的粗细 1–16，单位为像素 |
| `spinner` | 见“载入动画” | 载入动画的样式 |
| `label` | 文字，或 `{ "text", "face", "size", … }` | 整页载入时显示在动画旁的文字，见“载入动画” |

### 底纹

| `kind` | 样子 | `size` |
| --- | --- | --- |
| `dots`、`stripes`、`checker` | 圆点、斜线、棋盘格 | 间距 3–64，默认 12 |
| `grid` | 方格线 | 间距 3–240，默认 12 |
| `lattice` | 方格线加上两条对角线 | 间距 40–320，默认 160 |
| `cross` | 十字 | 间距 8–240，默认 32 |
| `contour` | 等高线 | 图块边长 200–1200，默认 640 |
| `halftone` | 由边缘向内逐行缩小的网点；`side` 可用 `bottom`（默认）或 `top` | 间距 4–24，默认 8 |

图片底纹 `{ "kind": "image", "src", "scale" }` 默认平铺；加上 `"fit": "cover"` 时只显示一张，铺满整个零件，适合用作登录页背景。

### 标记

```json
{ "kind": "bar", "side": "left", "align": "center", "size": 4, "length": 70, "pattern": "solid", "color": "$primary" }
{ "kind": "corner", "at": "br", "size": 8, "color": "$foreground/35" }
{ "kind": "bracket", "at": "tl", "size": 12, "width": 2, "inset": 0, "color": "$foreground/75" }
{ "kind": "text", "text": "{page}", "at": "tr", "size": 56, "color": "$foreground/10" }
{ "kind": "dots", "at": "tr", "size": 10, "rows": 44, "color": "$foreground/30" }
{ "kind": "index", "at": "tr", "size": 74, "color": "$primary", "ink": "$foreground", "label": "DICE!NEXT" }
```

- 色条 `bar`：`length` 为所在边长的百分比，`pattern` 可用 `solid`、`stripes` 或 `checker`。
- 角标 `corner` 为实心三角，角框 `bracket` 为 L 形线框。`at` 为 `tl`、`tr`、`br`、`bl`。
- 装饰文字 `text`：`size` 为大写字母的高度（6–160），`outline` 为描边粗细（0 为实心，最大 4），`stretch` 为字宽倍率（0.5–1.6），
  `spacing` 为字间距（0–1，相对字高），`italic` 为倾斜，`rotate` 可用 `0`、`90`、`-90`，`x`、`y` 为与所在角的距离（−64–64）。
  `face` 可用 `bold`（默认，粗体）、`mono`（等宽字体）或 `line`（细线字母，`outline` 为线条粗细，默认约为字高的八分之一）。
  字形随面板附带，两端画出来相同；只能使用英文字母（一律转为大写）、数字与常用符号，最多 48 个字符。
- `{page}` 代表当前页面的英文名称，例如 `STATISTICS`，只能用在 `page.header` 与 `login`；登录页的名称是 `LOGIN`。
  文字最多占所在零件宽度的 62%，超出时按比例缩小。
- 点阵 `dots` 从所在角向内逐渐变淡：`size` 为间距（4–24），`rows` 为排数（6–60）。
- 编号组合 `index`：大号页码截去下方约三分之一，页面名称紧接在切口下方；右侧是 `// 02 / 38` 与小字 `label`（最多 24 个字符）。
  `size` 为页码未截去时的高度（24–200），`color` 为页码的颜色，`ink` 为其余文字的颜色，默认 `$foreground`。只能用在 `page.header` 与 `login`。
  它最多占所在零件宽度的 40%；放在右侧时，页面标题与说明会让出相应的宽度，窄屏上说明从编号下方开始。登录页的编号固定为 00，窗口宽度不足 960
  且高度不足 760 时不显示。

并非每个零件都能更改全部内容：

- `page`、`sidebar`、`topbar`、`row`、`table.header`、`table.row` 占满整行或整边，只能更改 `fill`、`text`、
  `border`（仅颜色）、`texture`、`marks`、`font`。
- `page.header` 可以更改 `fill`、`border`、`shape`、`image`、`texture`、`marks`、`pad`。
- `page.title`、`section.title` 可以更改 `fill`、`text`、`shape`、`texture`、`marks`、`font`、`pad`。
- 其余零件可以更改除 `pad` 以外的全部内容。

- `page` 与 `login` 另外可以更改 `effects`；`login` 只能更改 `fill`、`texture`、`marks`、`place`、`effects`。
- 五种按钮、`nav.item`、`tabs.item` 与 `progress.bar` 另外可以更改 `motion`，不能写在 `states` 里。
- `topbar` 另外可以更改 `blur`。
- `scrollbar` 只能更改 `fill`、`shape`、`thickness`，套用到所有滚动条：`fill` 只使用单色，渐变取起始颜色；圆角只使用左上角的数值，
  切角按直角显示。
- `progress` 另外可以更改 `thickness`。`loading` 只能更改 `text`（动画与文字的颜色）、`spinner`、`label`。

## 动效

`effects` 是页面与登录页的动态背景，画在 `texture` 之上、`marks` 之下，不影响点按：

```json
"effects": [
  { "kind": "drift", "to": "left", "speed": 8 },
  { "kind": "particles", "style": "rise", "shape": "square", "color": "$primary/60", "size": 1.5, "count": 34, "speed": 18 },
  { "kind": "marquee", "text": "DICE!NEXT", "size": 230, "y": 100, "speed": 20, "color": "$foreground/5" },
  { "kind": "figure", "shape": "all", "size": 520, "x": 32, "y": 42, "seconds": 26, "color": "$foreground/85" }
]
```

| `kind` | 效果 | 内容 |
| --- | --- | --- |
| `drift` | 底纹匀速移动。渐变网点与图片不会移动 | `to` 为方向：`left`、`right`、`up`、`down`、`tl`、`tr`、`bl`、`br`；`speed` 为每秒 2–60 像素 |
| `particles` | 粒子 | `style`：`rise` 上升、`fall` 落下、`float` 漂浮、`link` 漂浮并以细线相连；`shape`：`dot` 或 `square`；其余见下 |
| `marquee` | 一行大字横向缓慢移动，首尾相接 | `text` 最多 24 个可用字符；`size` 为字高 60–640；`stretch` 为字宽 0.5–1.6；`y` 为垂直位置的百分比 −50–150，超出 0–100 时会裁掉一部分；`to` 为 `left` 或 `right`；`speed` 为每秒 2–60 像素 |
| `figure` | 由粒子聚成的骰子，缓慢旋转 | `shape` 可用 `d20`、`d12`、`d10`、`d8`、`d6`、`d4`，或 `all` 依次变换；`size` 为直径 120–900；`x`、`y` 为中心位置的百分比 0–100；`seconds` 为旋转一圈所需的时间 8–90。区域窄于 960 像素时缩小并移到上方中央 |

粒子的 `size` 为 1–8；`count` 为每百万平方像素的数量，5–150；`speed` 为每秒 2–120 像素。省略 `color` 时使用 `$primary/40`。

`motion` 是元件的动效：

| `kind` | 效果 |
| --- | --- |
| `wipe` | 悬停时，`states.hover` 的 `fill` 从左侧展开；不使用 `color` |
| `glow` | 悬停时发光 |
| `pulse` | 持续的呼吸光 |
| `tip` | 只用于 `progress.bar`，且进度条只能使用这一种：末端留出一道空隙，最前面的一小段缓慢变暗再亮起；胶囊形的进度条末端是圆点。不使用 `color` |

皮肤含有动效时，面板会提供“停止特效”按钮，位置在顶栏、登录页与界面皮肤设置；选择会保存。停止后画面静止：底纹、大字与骰子停在原处，漂浮的粒子不显示；
悬停与选中仍会变色。系统或浏览器设置了“减少动态效果”时，一律不播放。切角的元件没有外侧发光。

## 载入动画

`loading` 的 `text` 是动画线条与文字的颜色，移动的标记使用 `$primary`：

| `spinner` | 样式 |
| --- | --- |
| `ring` | 圆环（默认） |
| `line` | 细线上有一段粗短的标记来回移动，文字在左上方 |
| `bar` | 平直的色带上有一段标记来回移动，文字在左上方 |
| `pill` | 描边的胶囊里有一段标记来回移动，文字在上方居中 |
| `bracket` | 左上与右下的角括号围住文字，缓慢地张开与收拢 |
| `diamond` | 旋转的菱形，文字在下方 |
| `blocks` | 依次亮起的方块，文字在下方 |

`label` 最多 24 个字符，可用字符与装饰文字相同。写成对象时可以指定字形：`face`（默认 `line`）、`size`（6–32，默认 9）、
`outline`（0–2）、`stretch`（0.5–1.6）、`spacing`（0–1，默认 0.32）、`italic`，含义与装饰文字相同。只写文字时全部使用默认值。

```json
"loading": { "text": "$foreground", "spinner": "line", "label": { "text": "LOADING", "face": "line", "size": 9, "spacing": 0.32 } }
```

## 附加样式表

`web.css` 供需要更大自由度的皮肤使用，只在 WebUI 生效，App 会忽略。基本外观应写在 `skin.json`，这样两端都能显示。

- 每个零件都有 `data-skin` 标记，例如 `[data-skin="card"]`。与 `skin.json` 设置同一内容时，需要写明 `!important`。
- 可以使用普通规则、`@media`、`@supports` 与 `@keyframes`。其他规则（`@import`、`@font-face`、`@layer` 等）会被去掉。
- 动画会随“停止特效”一同停止。
- 可以用 `url(images/…)` 引用皮肤里的图片。引用其他网址的声明，以及值中含有反斜线的声明会被去掉，因此样式表不能向外部发送内容。
- 编辑器的“代码”会列出被去掉的内容。页面结构可能随版本改变，附加样式需要由作者自行维护。

## 检查

- 缺少基本信息或配色时，整份皮肤不能使用。
- 其他错误（未知零件、写错的颜色、不存在的状态等）只忽略该项并给出提示。新版本增加的零件在旧版本里同样会被忽略。
- 文字与底色的对比度低于 4.5 时给出提示，但不会阻止使用。

## 两端的差异

两端的结构不同，同一份皮肤有以下差别：

| 内容 | WebUI | App |
| --- | --- | --- |
| `topbar` | 每页顶部的操作栏 | 桌面端的标题栏与详情页标题区。手机页面的标题区沿用页面底色 |
| `page.header` | 每个页面 | 桌面端各页与手机主要页面。手机的二级页面没有页首 |
| `row` | 不使用 | 设置行与列表行 |
| `table.header`、`table.row` | 表格 | 不使用 |
| `toast` | 全部支持 | 底色只使用单色，渐变取起始颜色；不绘制底纹 |
| `page` | 全部支持 | 用户设置了背景图片时，不绘制底色、底纹与动态背景 |
| `loading` 的 `label` | 整页载入时显示 | 整页载入时显示；启动画面已有说明文字，不显示 |
| `scrollbar` | Firefox 只支持颜色 | 全部支持 |
| 动态背景 | 随屏幕刷新率 | 每秒约 30 次 |
| `sidebar`、`topbar` 的 `border` | 更改分隔线颜色 | 分隔线使用配色里的 `border` |

App 的主题色和圆角倍率在使用皮肤时由皮肤决定；字体、字号、背景图片与窗口圆角仍由用户设置。

## 恢复默认外观

- WebUI：在网址末尾加上 `?skin=off` 后打开。
- App：在“系统设置 › 界面设置”中将界面皮肤改为“默认”。

## 维护

- 零件与默认值定义在 `src/skin/spec.ts`，解析在 `parse.ts`，样式生成在 `compile.ts`；皮肤包的读写在 `pack.ts` 与 `zip.ts`，
  附加样式表的检查在 `extra.ts`，编辑器在 `src/pages/skin-editor-page.tsx`。增加零件、颜色或选项时，同时补上 `src/i18n/skin-editor.ts` 的名称。
- App 的 `lib/skin` 是同一套规则的另一份实现，皮肤包在 `skin_pack.dart`。更改规则后运行 `npm run skin:vectors` 更新 `vectors.json`，
  再在 App 仓库运行 `dart run tool/sync_skins.dart`；两边的测试会核对解析结果是否一致。
- `shapes.json` 是等高线与装饰文字的图形，由 `scripts/skin-shapes.py` 产生，两端共用。粗体字母取自 Inter，等宽字母取自
  JetBrains Mono，均为 SIL Open Font License 1.1；`index` 右侧的编号是自行绘制的线条。
- 新增 WebUI 页面时，在 `src/skin/page-name.ts` 补上英文名称；App 页面在 `V2PageHeader` 填写 `pageName`。
  新的名称同时加在 `src/skin/spec.ts` 的 `SKIN_PAGES` 末尾，页码就是所在的位置。
- 新页面使用共用元件即可跟随皮肤：WebUI 是 `src/components/ui`，App 是 `lib/widgets`。自行绘制的卡片，WebUI 加上
  `data-skin="card"`，App 使用 `tokens.skinned('card', BoxDecoration(…))`；App 的弹窗与进度条使用 `StudioDialog`、
  `StudioAlertDialog`、`StudioProgressBar`。
