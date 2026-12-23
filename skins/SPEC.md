# 皮肤规范（格式 1）

一份皮肤只有数据：颜色、每个零件的外观，以及可选的图片。WebUI 与 App 读取同一份
`skin.json`，各自绘制。皮肤不能包含脚本、样式表或外部网址，也不能改变页面布局与功能。

```text
my-skin/
├── skin.json
└── images/        可选，png / webp / jpg
```

内置皮肤放在本目录下，每套一个文件夹。`industrial/skin.json` 是完整示例。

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
面板会固定在该明暗模式。没有填写的颜色使用面板默认值。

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
| `texture` | `{ "kind", "color", "size" }` | 底纹：`dots`、`grid`、`stripes`；或 `{ "kind": "image", "src", "scale" }` 平铺图片 |
| `marks` | 最多 4 个 | 色条或角标，见下 |
| `shadow` | `{ "color", "x", "y", "blur" }` | 阴影。`null` 为无阴影。切角零件不绘制阴影 |
| `font` | `{ "weight", "spacing", "upper" }` | 字重 400–800、字间距 0–0.2（相对字号）、是否转为大写 |
| `pad` | 数值或上、右、下、左四个值 | 标题的内边距 0–24，给色条留出位置 |

```json
{ "kind": "bar", "side": "left", "align": "center", "size": 4, "length": 70, "pattern": "solid", "color": "$primary" }
{ "kind": "corner", "at": "br", "size": 8, "color": "$foreground/35" }
```

色条的 `length` 为所在边长的百分比，`pattern` 可用 `solid` 或 `stripes`；角标的 `at` 为 `tl`、`tr`、`br`、`bl`。

并非每个零件都能更改全部内容：

- `page`、`sidebar`、`topbar`、`row`、`table.header`、`table.row` 占满整行或整边，只能更改 `fill`、`text`、
  `border`（仅颜色）、`texture`、`marks`、`font`。
- `page.title`、`section.title` 可以更改 `fill`、`text`、`shape`、`texture`、`marks`、`font`、`pad`。
- 其余零件可以更改除 `pad` 以外的全部内容。

## 检查

- 缺少基本信息或配色时，整份皮肤不能使用。
- 其他错误（未知零件、写错的颜色、不存在的状态等）只忽略该项并给出提示。新版本增加的零件在旧版本里同样会被忽略。
- 文字与底色的对比度低于 4.5 时给出提示，但不会阻止使用。

## 两端的差异

两端的结构不同，同一份皮肤有以下差别：

| 内容 | WebUI | App |
| --- | --- | --- |
| `topbar` | 每页顶部的操作栏 | 桌面端的标题栏与详情页标题区。手机页面的标题区沿用页面底色 |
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

- 零件与默认值定义在 `src/skin/spec.ts`，解析在 `parse.ts`，样式生成在 `compile.ts`。
- App 的 `lib/skin` 是同一套规则的另一份实现。更改规则后运行 `npm run skin:vectors` 更新 `vectors.json`，
  再在 App 仓库运行 `dart run tool/sync_skins.dart`；两边的测试会核对解析结果是否一致。
- 新页面使用共用元件即可跟随皮肤：WebUI 是 `src/components/ui`，App 是 `lib/widgets`。自行绘制的卡片，WebUI 加上
  `data-skin="card"`，App 使用 `tokens.skinned('card', BoxDecoration(…))`；App 的弹窗与进度条使用 `StudioDialog`、
  `StudioAlertDialog`、`StudioProgressBar`。
