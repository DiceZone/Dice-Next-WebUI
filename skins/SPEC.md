# 皮肤规范（格式 1）

一份皮肤只有数据：颜色、每个零件的外观，以及可选的图片。WebUI 与 App 读取同一份
`skin.json`，各自绘制。皮肤不能包含脚本或外部网址，`skin.json` 也不能改变页面布局与功能。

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

内置皮肤放在本目录下，每套一个文件夹：`industrial`（工业）、`street`（街头，只有深色）、`tactical`（战术），都可以作为示例。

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
| `page`、`sidebar`、`topbar` | 页面底、侧边栏、顶栏 | – |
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
| `table.header`、`table.row` | 表头与表格行（仅 WebUI） | `table.row`：hover selected |

`button` 与 `badge` 可以单独填写，作为同组零件的共用内容；`button.primary` 里写了的内容优先。

状态写在 `states` 里，只需填写与平时不同的部分：

```json
"button.primary": {
  "fill": "$primary",
  "states": { "hover": { "fill": "#141414", "text": "$primary" } }
}
```

同时处于多个状态时，按 hover → selected → pressed → focus → disabled 的顺序，以靠后的为准。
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

### 底纹

| `kind` | 样子 | `size` |
| --- | --- | --- |
| `dots`、`grid`、`stripes`、`checker` | 圆点、方格线、斜线、棋盘格 | 间距 3–64，默认 12 |
| `cross` | 十字 | 间距 8–96，默认 32 |
| `contour` | 等高线 | 图块边长 200–1200，默认 640 |
| `halftone` | 由边缘向内逐行缩小的网点；`side` 可用 `bottom`（默认）或 `top` | 间距 4–24，默认 8 |

### 标记

```json
{ "kind": "bar", "side": "left", "align": "center", "size": 4, "length": 70, "pattern": "solid", "color": "$primary" }
{ "kind": "corner", "at": "br", "size": 8, "color": "$foreground/35" }
{ "kind": "bracket", "at": "tl", "size": 12, "width": 2, "inset": 0, "color": "$foreground/75" }
{ "kind": "text", "text": "{page}", "at": "tr", "size": 56, "color": "$foreground/10" }
```

- 色条 `bar`：`length` 为所在边长的百分比，`pattern` 可用 `solid`、`stripes` 或 `checker`。
- 角标 `corner` 为实心三角，角框 `bracket` 为 L 形线框。`at` 为 `tl`、`tr`、`br`、`bl`。
- 装饰文字 `text`：`size` 为大写字母的高度（6–160），`outline` 为描边粗细（0 为实心，最大 4），`stretch` 为字宽倍率（0.5–1.6），
  `spacing` 为字间距（0–1，相对字高），`italic` 为倾斜，`rotate` 可用 `0`、`90`、`-90`，`x`、`y` 为与所在角的距离（−64–64）。
  字形随面板附带，两端画出来相同；只能使用英文字母（一律转为大写）、数字与常用符号，最多 48 个字符。
- `{page}` 代表当前页面的英文名称，例如 `STATISTICS`，只能用在 `page.header`。文字最多占页首宽度的 62%，超出时按比例缩小。

并非每个零件都能更改全部内容：

- `page`、`sidebar`、`topbar`、`row`、`table.header`、`table.row` 占满整行或整边，只能更改 `fill`、`text`、
  `border`（仅颜色）、`texture`、`marks`、`font`。
- `page.header` 可以更改 `fill`、`border`、`shape`、`image`、`texture`、`marks`、`pad`。
- `page.title`、`section.title` 可以更改 `fill`、`text`、`shape`、`texture`、`marks`、`font`、`pad`。
- 其余零件可以更改除 `pad` 以外的全部内容。

## 附加样式表

`web.css` 供需要更大自由度的皮肤使用，只在 WebUI 生效，App 会忽略。基本外观应写在 `skin.json`，这样两端都能显示。

- 每个零件都有 `data-skin` 标记，例如 `[data-skin="card"]`。与 `skin.json` 设置同一内容时，需要写明 `!important`。
- 可以使用普通规则、`@media`、`@supports` 与 `@keyframes`。其他规则（`@import`、`@font-face`、`@layer` 等）会被去掉。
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
| `page` | 全部支持 | 用户设置了背景图片时，不绘制底色与底纹 |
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
- `shapes.json` 是等高线与装饰文字的图形，由 `scripts/skin-shapes.py` 产生，两端共用。字母取自 Inter（SIL Open Font License 1.1）。
- 新增 WebUI 页面时，在 `src/skin/page-name.ts` 补上英文名称；App 页面在 `V2PageHeader` 填写 `pageName`。
- 新页面使用共用元件即可跟随皮肤：WebUI 是 `src/components/ui`，App 是 `lib/widgets`。自行绘制的卡片，WebUI 加上
  `data-skin="card"`，App 使用 `tokens.skinned('card', BoxDecoration(…))`；App 的弹窗与进度条使用 `StudioDialog`、
  `StudioAlertDialog`、`StudioProgressBar`。
