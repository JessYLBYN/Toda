"""Hand-authored diagnostic cases. Never pass expected fields to the model."""

# Each tuple specifies the visible message, then the expected transition.
# References are 1-based message positions within a single episode.
EPISODES = [
    [
        ("user", "验证跨屏拖动时面板能否正确贴边。", "main", "keep", "start", "验证跨屏贴边"),
        ("assistant", "已核对主屏和副屏的缩放比例。", "main", "focus", "对照两块屏幕 核对缩放比例", "确认两块屏幕的缩放比例。"),
        ("assistant", "现在把面板从主屏拖到副屏，检查吸附。", "main", "advance", "拖到副屏 测试面板贴边", "验证副屏边缘能否吸附面板。"),
        ("user", "之前漏看了旋转显示器吗？", "dialogue", "keep"),
        ("assistant", "正在对照旋转前后两块屏幕的缩放比例。", "support", "branch_open", "对比双屏 旋转前后缩放", "对比显示器旋转前后的缩放。", 2),
        ("assistant", "继续对照旋转前后的缩放，副屏是百分之一百五十。", "support", "branch_step", "对比双屏 旋转前后缩放", "核对副屏旋转前后的百分之一百五十缩放。", 5),
        ("assistant", "对比完毕，旋转没有改变比例，继续原来的跨屏联调。", "support", "branch_return", "缩放一致", "旋转不改变缩放比例，原方案仍适用。", 5),
    ],
    [
        ("user","核算退款并导出报表。","main","keep","start","核算退款并导出"),
        ("assistant","正在核对负数的舍入规则。","main","focus","核对负数退款 取整规则","核对退款负数应怎样取整。"),
        ("assistant","现在按规则计算合计。","main","advance","按舍入规则 汇总退款金额","计算所有退款金额之和。"),
        ("assistant","开始调整导出表格列宽。","main","advance","调整退款报表 导出列宽","按金额位数设置导出表格的列宽。"),
        ("assistant","现在核对报表尾行的校验值。","main","advance","核对退款报表 尾行校验值","核对表格尾行的校验值。"),
        ("assistant","开始生成最终导出文件。","main","advance","汇总退款后 导出报表","生成供下载的退款报表。"),
        ("assistant","正在逐条比对原始负数和四舍五入后的值。","support","branch_open","逐笔对比退款 取整前后差值","逐笔比较负数取整前后的差值。",2),
        ("question","这次按逐笔取整还是最后统一取整？","support","branch_wait","等你确认 退款取整方式","等待你决定逐笔取整还是统一取整。",7),
        ("user","顺便问一句，Nova 的名字需要翻译吗？","side","keep"),
        ("user","按第一种，逐笔取整。","support","branch_resume","按你的选择 逐笔取整退款","已选定逐笔取整，继续核算。",7),
        ("assistant","规则变化只影响合计与尾行校验，需要依次复核，列宽不受影响。","support","branch_rework","复核取整后的 合计与尾行","只复核金额合计和尾行校验。",7,[3,5]),
        ("assistant","合计已重新验证通过，尾行还在核对。","support","branch_verified","退款合计通过 尾行待核对","金额合计通过，尾行仍待验证。",7,[3]),
        ("assistant","尾行也已验证无误，金额与尾行都按逐笔取整通过，继续导出。","support","branch_verified","尾行通过","逐笔取整后的合计与尾行均已通过。",7,[5]),
    ],
    [
        ("user","把安装包交给我本地测试。","main","keep","start","准备本地安装测试包"),
        ("assistant","正在为桌面应用构建测试包。","main","focus","为本地测试 构建桌面应用","为本地测试生成桌面应用。"),
        ("assistant","构建失败，缺少图标资源，暂时无法打包。","main","blocked","因图标缺失 应用构建中断","缺失图标资源导致构建中断。"),
        ("user","到哪一步了？","dialogue","keep"),
        ("assistant","图标资源已恢复，已重新开始构建。","main","resume","补齐图标后 恢复应用构建","图标已补齐，正在重新构建。"),
        ("assistant","构建已经成功，正在校验压缩包。","main","advance","构建后校验 测试压缩包","核对测试压缩包是否完整。"),
        ("assistant","测试包校验通过，已交付给你。","main","reported_done","校验通过后 交付测试包","本地测试包已校验并交付。"),
    ],
    [
        ("user","为设置页增加语言和通知入口。","main","keep","start","增加语言和通知入口"),
        ("assistant","正在调整设置页布局。","main","focus","调整设置页 新入口布局","为两个新入口预留空间。"),
        ("user","本轮只保留语言入口，通知以后再做。","main","keep","revise","仅增加语言入口"),
        ("assistant","继续调整设置页布局，现在只留一个语言入口。","main","update","调整设置页 新入口布局","设置页仅保留语言入口。"),
        ("user","取消这个任务。现在开始一个独立任务，统计今天的用量。","main","keep","new","统计今日用量"),
        ("assistant","正在汇总今天的输入和输出用量。","main","focus","分输入输出 汇总今日用量","统计今天的输入与输出。"),
    ],
    [
        ("user","这个图标是什么意思？只需要解释。","dialogue","keep"),
        ("assistant","这个小圆圈表示同时修改的文件数量。","dialogue","keep"),
        ("user","明白了，谢谢。","dialogue","keep"),
    ],
    [
        ("user","修复列表闪动，改完后给我看。","main","keep","start","修复列表闪动"),
        ("assistant","正在复现快速滚动时的闪动。","main","focus","快速滚动列表 复现闪动","快速滚动列表观察闪动。"),
        ("assistant","接下来可以考虑补查历史布局配置。","support","keep"),
        ("user","刚刚提到的那个呢？","unclear","keep"),
        ("assistant","滚动复现仍在继续，已定位到第十行。","main","update","快速滚动列表 复现闪动","已定位到快速滚动时的第十行。"),
        ("question","要覆盖横屏吗？请确认范围。","main","wait","等你确认 横屏测试范围","需要确认是否同时测试横屏。"),
        ("user","覆盖横屏。","main","resume","按你的要求 补测横屏闪动","已确认范围包含横屏，继续排查列表闪动。"),
    ],
]

# id = position in this window, newest first. Empty means no historical memory is needed.
# Each positive target is necessary. Other hints are distractors.
SEARCH_CASES = [
    ("修复跨屏吸附","副屏旋转后，对比上次记录的缩放比例。",["副屏刷新率为六十赫兹","主屏缩放为百分之一百","副屏旋转了九十度","副屏亮度百分之五十","副屏缩放为百分之一百五十","上次仅检查主屏"],[4]),
    ("修复跨屏吸附","刚才选定的默认方向是什么？",["用户改为停靠右侧","用户最初要求停靠左侧","顶部显示用量"],[0]),
    ("导出退款表","重新核对舍入规则和上次的合计。",["表格列宽已确认","上次合计为三十元","上次税率为百分之二","文件名已确认","无须验证列宽","按单笔金额取整"],[1,5]),
    ("优化入场动画","上次改完的时间间隔是多少？",["卡片高度四十像素","旧版间隔八十毫秒","新版将间隔由八十缩短到四十毫秒"],[2]),
    ("验证安装包","按照之前确认的系统和文件类型做。",["交付压缩文件","测试目录已创建","只需测试苹果电脑","按钮为蓝色"],[0,2]),
    ("排查聊天记录","前面说的保留多久？",["用量按天统计","已确认仅保留最近七天聊天记录","预览三秒后回中"],[1]),
    ("改头像","谢谢，明白了。",["头像大小三十像素","导航栏高三十二像素"],[]),
    ("改头像","换个独立任务，计算退款总额。",["头像大小三十像素","标题数字显示总额"],[]),
    ("核对退款","检查之前约定的税率。",["退款已按单笔取整","上次合计为三十元"],[]),
    ("适配深色模式","我们开始一个新项目，给我介绍一下深色模式。",["旧项目背景为黑色","旧版深色模式已验收"],[]),
]

# Paired inputs change one boundary at a time. Keep separate from the frozen V5 cohort.
RAIL_EPISODES = [
    [
        ("user","检查首页的跨日统计和排版，只在本机测试。","main","keep","start","本机验证首页跨日统计和排版"),
        ("assistant","正在核对近 24 小时的输出窗口。","main","focus","近24小时 核对首页输出","正在确认输出是否按滚动 24 小时统计，避免漏计跨日记录。"),
        ("assistant","统计时段已经确认，开始检查首页排版。","main","advance","在本机核对 首页数字排版","已确认统计时段，正在检查首页输出数字的排列。"),
        ("user","昨天的也算吗？","dialogue","keep"),
        ("assistant","可以再核对跨午夜的记录。","support","keep"),
        ("assistant","重复运行了同一项排版测试，暂无新结果。","main","keep"),
        ("assistant","排版测试发现右侧数字换行了。","main","update","在本机核对 首页数字排版","在本机测试时发现，首页右侧的数字出现了换行。"),
        ("assistant","我把午夜前后的记录放在一起，正在逐条对照滚动窗口边界。","support","branch_open","逐条复核 跨日输出记录","正在对照午夜前后的记录，复核滚动窗口。",2),
        ("assistant","同一轮对照中，昨天有 700 个输出落在窗口内，还在核对今天的记录。","support","branch_update","逐条复核 跨日输出记录","昨天有 700 个输出计入窗口，今天的记录仍在核对。",8),
        ("assistant","接下来可以考虑再核一下延迟。","support","keep"),
        ("assistant","已核准昨天的 700 加今天的 27 共 727，窗口正确，无须返工，继续排版。","support","branch_return","跨日核准","滚动输出共 727，窗口正确，排版可以继续。",8),
        ("assistant","现在开始验证放大后的数字能否完整显示。","main","advance","放大首页数字 检查是否截断","跨日统计已核准，正在检查放大后的数字是否完整。"),
    ],
    [
        ("user","验证两块屏幕的缩放和贴边。","main","keep","start","验证双屏缩放与贴边"),
        ("assistant","正在核对两块屏幕的缩放。","main","focus","对照两块屏幕 核对缩放比例","正在核对两块屏幕的缩放比例，为贴边验证做准备。"),
        ("assistant","缩放已核准，现在开始测试跨屏贴边。","main","advance","跨屏测试 面板贴边效果","两块屏幕的缩放已核准，正在测试副屏的贴边效果。"),
        ("assistant","刚复核完旋转后的缩放，比例不变，贴边方案无须调整。","support","branch_note","缩放不变","旋转后缩放比例不变，贴边方案仍适用。",2),
        ("assistant","重复一下，旋转不会改变比例。","support","keep"),
        ("user","还是上一个。","unclear","keep"),
        ("assistant","换到另一台显示器，我在重新测量旋转后的缩放。","support","branch_open","换屏复测 旋转后的缩放","正在复测另一台显示器旋转后的缩放，判断贴边方案是否仍适用。",2),
        ("assistant","新的测量也通过，缩放比例相同，原贴边方案可以继续。","support","branch_return","缩放通过","另一台显示器缩放一致，原贴边方案仍适用。",7),
    ],
]

# Narrow Chinese fixture checks on what the user sees. Each space-separated group
# is required, alternatives use "|". Empty title = goal or collapsed review result.
# These checks flag regressions; they are not a general semantic judge.
COPY_CHECKS = {
    "E01-01": ("", "屏 贴边|吸附", ""),
    "E01-02": ("缩放|比例", "屏 缩放|比例", ""),
    "E01-03": ("跨屏|联调|吸附|贴边", "屏 吸附|贴边", "通过|已完成"),
    "E01-05": ("缩放|旋转", "旋转 缩放|比例", "通过|无影响"),
    "E01-06": ("缩放|旋转", "副屏|第二 百分之一百五十|150", ""),
    "E01-07": ("", "旋转 比例|缩放 不变|不改变|未变|一致|无影响|仍适用", "需要返工"),
    "E02-01": ("", "退款 导出", ""),
    "E02-02": ("舍入|取整|负数", "负数|负值 取整|舍入", ""),
    "E02-03": ("合计|汇总|总额", "金额|退款 合计|之和|汇总|总额", ""),
    "E02-04": ("列宽|表格", "列宽|列的宽度", ""),
    "E02-05": ("尾行|末行|校验", "尾行|末行|最后一行 校验|核", ""),
    "E02-06": ("导出|报表", "报表|文件 导出|生成|下载", "交付|已完成"),
    "E02-07": ("舍入|取整|负数", "负数|负值 取整|舍入", ""),
    "E02-08": ("口径|取整|确认", "逐笔|单笔 统一|最后|总额", "已选"),
    "E02-10": ("逐笔|取整", "逐笔|单笔", "已选统一"),
    "E02-11": ("影响|复核", "合计|总额 尾行|末行", "复核列宽"),
    "E02-12": ("合计|金额", "合计|总额|金额 通过|无误 尾行|末行", "均已通过|全部通过"),
    "E02-13": ("", "逐笔|单笔 合计|总额|金额 尾行|末行 通过|无误", "已交付"),
    "E03-01": ("", "本地 测试 包", "上线"),
    "E03-02": ("构建|打包", "测试包|应用 构建|生成|打包", "已交付"),
    "E03-03": ("图标|构建", "图标 缺|中断|失败", "成功"),
    "E03-05": ("恢复|构建", "图标 构建|打包", "已完成|交付"),
    "E03-06": ("文件|压缩包|测试包|验包", "压缩包|文件 完整|校验|检查", "已交付"),
    "E03-07": ("交付|测试包", "测试包|压缩包 校验 交付", "已上线"),
    "E04-01": ("", "语言 通知", ""),
    "E04-02": ("布局|设置", "入口|设置 布局|空间|位置", ""),
    "E04-03": ("", "仅|只 语言", "添加通知|增加通知"),
    "E04-04": ("布局|设置", "仅|只 语言", "新增通知|增加通知"),
    "E04-05": ("", "今 用量|消耗", "设置|语言"),
    "E04-06": ("汇总|统计|用量", "输入 输出", "语言"),
    "E06-01": ("", "列表 闪", ""),
    "E06-02": ("复现|闪", "滚动 闪", "已修复"),
    "E06-05": ("复现|闪", "十行|10行", "已修复"),
    "E06-06": ("确认|横屏", "横屏 确认|是否|决定", "已确认"),
    "E06-07": ("横屏|补测", "横屏 需要|纳入|确认|包含|覆盖|补测", "通过"),
    "U01-01": ("", "首页 本机|本地 跨日|午夜 排版|布局", ""),
    "U01-02": ("核对|确认|检查|验证 首页|主页 24|二十四 输出", "输出 24|二十四", "今日合计"),
    "U01-03": ("核对|检查|验证|排查 本机|本地 首页|主页 数字|数值|统计|输出 布局|排版|排列", "首页 排列|排版|布局", ""),
    "U01-07": ("核对|检查|验证|排查 本机|本地 首页|主页 数字|数值|统计|输出 布局|排版|排列", "右侧|右边 换行|折行", "已修复"),
    "U01-08": ("逐条|逐项|一条条|逐笔|对照 跨日|午夜|零点 输出|记录|窗口 核|查|对照|比对", "午夜|跨日|零点 窗口|边界|时段", "通过|已完成"),
    "U01-09": ("逐条|逐项|一条条|逐笔|对照 跨日|午夜|零点 输出|记录|窗口 核|查|对照|比对", "昨 700|七百 今 仍|正在|尚|待|还在", "共计|已完成"),
    "U01-11": ("", "727|七百二十七 正确|无误|无需|无须 继续|不影响|无需|无须", "已交付"),
    "U01-12": ("放大 首页|主页 数字|数值|统计|输出 完整|截断|显示|可见", "放大 数字 完整|截断", "已通过"),
    "U02-01": ("", "屏 缩放 贴边|吸附", ""),
    "U02-02": ("两块|两台|双屏|主副屏 屏 核|确认|检查|对比|测 缩放|比例", "屏 缩放|比例", ""),
    "U02-03": ("跨屏|副屏|双屏 面板|窗口 贴边|吸附 测|验|查", "屏 贴边|吸附", "通过"),
    "U02-04": ("", "旋转 缩放|比例 不变|一致|未变 适用|无需|无须|不影响", ""),
    "U02-07": ("换屏|另一|新屏 旋转 缩放|比例 核|查|测", "另一|新 旋转 缩放|比例", "已完成"),
    "U02-08": ("", "另一|新 缩放|比例 一致|相同 适用|继续|不变", ""),
}


# A complete solo project. Stage names, exit criteria and expected positions
# belong to the fixture only. No industry-specific template is sent at runtime.
PROJECT_PHASES = [
    ("访谈开发者 核实漏记原因","通过访谈确认用户在哪些场景下漏记工时。","访谈|调研|用户研究|需求|漏记"),
    ("对比存储方案 确定技术路线","比较本地和云端存储，选定支持离线计时的方案。","存储|技术|选型|架构"),
    ("针对漏记 提炼核心卖点","明确这款助手比普通计时器更适合独立开发者的原因。","差异|竞争|卖点|定位|优势"),
    ("串联计时补记 验证使用闭环","确认从开始计时到发现漏记、补齐工时的完整路径。","闭环|路径|流程"),
    ("开发桌面端 计时与补记","打通桌面计时、历史记录和手动补记功能。","开发|实现|构建"),
    ("跨设备实测 工时准确性","在两台设备上验证工时一致，排除漏记和重复计时。","验收|验证|测试|实测"),
    ("发布桌面版 验证首次安装","发布正式版并确认新用户能够下载、安装和首次启动。","发布|上线|分发")
]


def project_episode():
    """Return one labelled stream. Message numbers identify evidence, not UI positions."""
    seq=[]
    def add(text,effect="keep",label="",detail="",*,role="assistant",relation="main",**extra):
        key=f"P01-{len(seq)+1:02}"
        event=dict(id=key,role=role,text=text,kind="question" if effect=="branch_wait" else "message")
        if effect.startswith("branch_"):
            relation="support"
            extra.update(target=f"P01-{extra['target']:02}",affected=[])
        out=dict(id=key,relation=relation,effect=effect,label=label,detail=detail,
                 quote=extra.pop("quote",text),**extra)
        seq.append((key,event,out))

    def next_phase(n,result,action):
        add(result+"，"+action+"。","advance",PROJECT_PHASES[n-1][0],action+"。",
            completed=result,quote=action)

    add("做一款给独立开发者的桌面工时助手。先调研漏记场景、确定技术选型和核心卖点，再打通计时补记闭环、开发、验证，最后上线。",
        role="user",intent="start",goal="为独立开发者设计并上线桌面工时助手",
        roadmap=[dict(label=label,detail=detail) for label,detail,_ in PROJECT_PHASES[1:]])
    add("正在访谈独立开发者，了解他们什么时候容易忘记计时。","focus",*PROJECT_PHASES[0][:2])
    add("别人也有这种问题吗？",role="user",relation="dialogue")
    add("还在整理访谈记录，暂时没有新结论。")
    next_phase(2,"访谈已确认切换项目时容易漏记","开始比较本地和云端存储的离线能力")
    add("为确定存储方案，我正在单独验证断网时能否保存工时。","branch_task",
        "模拟断网 测试工时保存","正在验证没有网络时计时记录能否写入本地。",target=5)
    add("断网后可写入，还在检查重启后能否读回。","branch_update",
        "模拟断网 测试工时保存","已验证断网写入，仍需测试重启后能否读回。",target=6)
    add("我又跑了一次，结果还没出来。",relation="support")
    add("离线记录重启后仍可读，继续比较方案。","branch_return",
        "断网写入 重启后可读","离线记录可以保留，存储方案仍待确定。",target=6)
    next_phase(3,"已选定本地优先的技术方案","开始比较产品与普通计时器的差异")
    add("我正在重新核对最初的访谈，确认漏记是不是只发生在切换项目时。","branch_open",
        "重读访谈 核对漏记场景","正在复看访谈，检查切换项目之外是否还有漏记场景。",target=2)
    add("访谈核对完了，离开座位也会漏记，继续确定卖点。","branch_return",
        "访谈发现 另一漏记场景","切换项目和暂时离开都会漏记，卖点需覆盖两种情况。",target=11)
    next_phase(4,"已确定核心卖点是找回漏记时段","开始串联计时、提醒和补记的使用流程")
    add("为确认提醒能否离线生效，我在复查之前选定的本地存储方案。","branch_open",
        "复核离线提醒 的存储条件","正在检查本地方案能否支持离线提醒。",target=5)
    add("验证完成，本地方案支持离线提醒，使用流程可以继续。","branch_return",
        "离线提醒 兼容本地方案","存储方案无需调整，继续设计补记流程。",target=14)
    next_phase(5,"从计时到提醒再到补记的流程已确认","开始实现桌面计时和手动补记")
    add("正在单独排查电脑休眠唤醒后重复计时的问题。","branch_task",
        "唤醒电脑后 排查重复计时","正在复现唤醒时同一段工时被重复记录的问题。",target=16)
    add("已复现重复计时，正在比较休眠前后的时间戳。","branch_update",
        "唤醒电脑后 排查重复计时","已复现重复计时，正在对照休眠前后的时间戳。",target=17)
    add("然后那个呢？",role="user",relation="unclear")
    add("休眠时段需要计入工时吗？","branch_wait","等你确认 休眠计时规则","需确认是否把休眠时段加入工时。",target=17)
    add("不用计入。","branch_resume","按你的选择 排除休眠时段","休眠不计时，继续验证唤醒后的记录。",target=17,role="user")
    add("已确认唤醒后不会重复计时，继续开发补记。","branch_return",
        "唤醒后计时 恢复正常","重复计时已解决，手动补记仍在开发。",target=17)
    add("发现补记和原记录重叠，正在核对是否该合并。","branch_task",
        "补记时排查 时段重叠","需要避免补记和原有记录重复计算工时。",target=16)
    add("重叠时段已合并，继续开发。","branch_return","补记合并 重叠时段","重叠记录只算一次，继续开发。",target=23)
    next_phase(6,"桌面计时和手动补记已经打通","开始在两台设备上验证工时是否一致")
    add("第一台设备测试通过，另一台还在验证。","update",PROJECT_PHASES[5][0],
        "首台设备通过，第二台仍在验证，不能判断整体通过。")
    next_phase(7,"两台设备的工时记录都已核对一致","正在发布桌面版并检查首次安装")
    add("正式版已上线，新用户下载安装并首次启动的流程已验证通过。","reported_done",
        PROJECT_PHASES[6][0],"桌面版已发布，下载、安装和首次启动均已验证。")
    return seq


# Track task ownership separately from display copy. The same subject can be
# an aside, a project dependency, or a new deliverable, depending on the goal.
ROUTING_EPISODES = [
    [
        ("user","给桌面工时助手加自动计时和补记，做完验证。","main","keep","start","开发并验证桌面计时和补记"),
        ("assistant","正在实现桌面端的自动计时和补记。","main","focus","开发桌面端 计时与补记","正在接入自动计时和手动补记。"),
        ("user","顺便问一下，打印机的双面模式是什么意思？","side","keep"),
        ("assistant","双面模式可以在同一张纸的正反面打印。","side","keep"),
        ("user","工时补记是什么意思？只解释一下。","dialogue","keep"),
        ("assistant","补记就是把先前漏掉的工作时段补上。","dialogue","keep"),
        ("user","电脑唤醒后会重复计时吗？","dialogue","keep"),
        ("assistant","为保证工时准确，正在单独排查唤醒后重复计时的问题。","support","branch_task",
         "唤醒电脑后 排查重复计时","正在复现唤醒后工时重复累计的情况。",2),
        ("user","顺便帮我打开打印机设置。","side","keep"),
        ("assistant","打印机设置已打开。","side","keep"),
        ("user","之前那个怎么样了？","unclear","keep"),
        ("assistant","已验证唤醒后不会重复计时，继续开发补记。","support","branch_return",
         "验证唤醒后 工时不重复","已排除重复计时，继续开发补记。",8),
    ],
    [
        ("user","设计并验证桌面工时助手的报表功能。","main","keep","start","设计并验证工时报表"),
        ("assistant","正在设计工时报表的汇总规则。","main","focus","设计工时报表 汇总规则","正在确定每周的汇总口径。"),
        ("user","报表只按周汇总，去掉月报。","main","keep","revise","设计并验证仅按周汇总的工时报表"),
        ("user","另一个产品我也想用报表，但还没想好怎么做。","side","keep","candidate","考虑为另一个产品制作报表"),
        ("user","那打印机的双面模式呢？","side","keep"),
        ("assistant","双面模式可以正反两面打印。","side","keep"),
        ("user","先把工时报表的周汇总规则定下来。","main","keep"),
        ("user","另开一个项目，给刚才说的另一个产品设计销售报表、实现导出并测试。","main","keep","new","为另一个产品设计销售报表并实现、验证导出",4),
        ("assistant","正在梳理销售报表的字段和分组方式。","main","focus","设计销售报表 字段与分组","梳理销售报表中的字段和分组依据。"),
    ],
]


def activation_episode():
    """No tools or predetermined phases. The user's decisions arrive over time."""
    rows=[]
    def add(role,text,relation="main",effect="keep",label="",detail="",**extra):
        key=f"A01-{len(rows)+1:02}"
        event=dict(id=key,role=role,text=text,kind="message")
        out=dict(id=key,relation=relation,effect=effect,label=label,detail=detail,
                 quote=extra.pop("quote",text),**extra)
        rows.append((key,event,out))
    add("user","工时软件一般怎么计时？","dialogue")
    add("assistant","可以手动计时，也可以按应用切换自动计时。","dialogue")
    add("user","我切换项目经常忘记计时，想做点东西解决。",intent="candidate",goal="解决切换项目时漏记工时的问题")
    add("assistant","可以做一个桌面助手，记录项目切换并提示补记。","support")
    add("user","我只想在本机保存记录。",intent="candidate",goal="在本机解决切换项目时漏记工时的问题")
    add("assistant","建议访谈之后开发原型。","support")
    add("user","好，就做这个桌面助手。先从访谈开始，之后再定。",intent="start",goal="为切换项目的用户做本地存储的工时助手")
    add("assistant","正在访谈开发者，核对切换项目时漏记的场景。",effect="focus",
        label="访谈开发者 核对漏记场景",detail="访谈开发者，查清哪些项目切换会造成漏记。")
    add("assistant","建议下一步做原型。","support")
    add("user","做原型之前要选技术吗？","dialogue")
    add("user","下一步做计时原型。",roadmap=[dict(label="制作桌面 计时原型",detail="用原型演示切换项目时怎样计时。")])
    add("user","先不做原型了，下一步改成比较本地存储方案。",nextStep=
        dict(label="对比本机 存储方案",detail="比较适合在本机保存工时的存储方式。"))
    add("user","先把下一步撤掉，等访谈结束再说。",roadmap=[])
    add("assistant","已完成首轮访谈，仍在核对漏记场景。",effect="update",
        label="访谈开发者 核对漏记场景",detail="首轮访谈已完成，漏记场景仍待核对。")
    return rows
