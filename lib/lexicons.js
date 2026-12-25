/**
 * Word lists used by the offline rule engine.
 *
 * Everything here is deterministic and auditable. Lists are deliberately
 * conservative: a rule hit is a *candidate*, never a conclusion. Nothing in
 * this file performs or claims a psychological diagnosis.
 */

export const ENGINE_VERSION = 'diary-lens-rules/0.1.1'
export const LEXICON_VERSION = 'zh-lens-lex-v2'
export const SCHEMA = 'diary-lens/v1'

export const ALLOWED_RELATIONS = ['partner', 'family', 'friend', 'classmate', 'colleague', 'other']
export const MAJOR_TIMELINE_TYPES = ['move', 'milestone', 'conflict', 'decision', 'relationship', 'other']
/** Legacy types kept so old outputs still verify; emotion/reflection/routine/event are never shown. */
export const LEGACY_TIMELINE_TYPES = ['event', 'emotion', 'reflection', 'routine', 'goal']
export const HIDDEN_TIMELINE_TYPES = ['emotion', 'reflection', 'routine', 'event', 'goal']
export const ALLOWED_TIMELINE_TYPES = [...MAJOR_TIMELINE_TYPES, ...LEGACY_TIMELINE_TYPES]
export const ALLOWED_CONFIDENCE = ['exact', 'approx']

export const RELATION_CN = {
  partner: '伴侣',
  family: '家人',
  friend: '朋友',
  classmate: '同学',
  colleague: '同事/同行',
  other: '其他',
}

/** Role words that reliably refer to a recurring person in Chinese diaries. */
export const ROLE_SPECS = [
  { key: 'partner', name: '女朋友', relation: 'partner', aliases: ['女朋友', '女友'] },
  { key: 'mother', name: '妈妈', relation: 'family', aliases: ['妈妈', '老妈', '母亲'] },
  { key: 'father', name: '爸爸', relation: 'family', aliases: ['爸爸', '老爸', '父亲'] },
  { key: 'grandma', name: '奶奶', relation: 'family', aliases: ['奶奶'] },
  { key: 'grandpa', name: '爷爷', relation: 'family', aliases: ['爷爷'] },
  { key: 'maternal_grandma', name: '姥姥', relation: 'family', aliases: ['姥姥', '外婆'] },
  { key: 'maternal_grandpa', name: '姥爷', relation: 'family', aliases: ['姥爷', '外公'] },
  { key: 'sibling_older_brother', name: '哥哥', relation: 'family', aliases: ['哥哥'] },
  { key: 'sibling_older_sister', name: '姐姐', relation: 'family', aliases: ['姐姐'] },
  { key: 'sibling_younger_brother', name: '弟弟', relation: 'family', aliases: ['弟弟'] },
  { key: 'sibling_younger_sister', name: '妹妹', relation: 'family', aliases: ['妹妹'] },
  { key: 'roommate', name: '舍友', relation: 'friend', aliases: ['舍友', '室友'] },
  { key: 'advisor', name: '导师', relation: 'other', aliases: ['导师'] },
]

/** Common Chinese surnames (single-character) for candidate name detection. */
export const SURNAMES = new Set(
  ('赵钱孙李周吴郑王冯陈褚卫蒋沈韩杨朱秦尤许何吕施张孔曹严华金魏陶姜戚谢邹喻柏水窦章云苏潘葛奚范彭郎鲁韦昌马苗凤花方俞任袁柳鲍史唐费廉岑薛雷贺倪汤滕殷罗毕郝邬安常乐于时傅皮卞齐康伍余元卜顾孟平黄和穆萧尹姚邵湛汪祁毛禹狄米贝明臧计伏成戴谈宋茅庞熊纪舒屈项祝董梁杜阮蓝闵席季麻强贾路娄危江童颜郭梅盛林刁钟徐丘骆高夏蔡田樊胡凌霍虞万支柯管卢莫经房裘缪干解应宗丁宣邓郁单杭洪包诸左石崔吉龚程嵇邢滑裴陆荣翁荀羊惠甄曲家封芮储靳段富巫乌焦巴弓牧山谷车侯全班秋仲伊宫宁仇栾甘厉戎祖武符刘景詹束龙叶幸司韶郜黎蓟薄印宿白怀蒲邰从鄂索咸籍赖卓蔺屠蒙池乔阴胥能苍双闻莘党翟谭贡劳逄姬申扶堵冉宰郦雍却璩桑桂濮牛寿通边扈燕冀郏浦尚农温别庄晏柴瞿阎充慕连茹习宦艾鱼容向古易慎戈廖庾终暨居衡步都耿满弘匡国文寇广禄阙东欧殳沃利蔚越隆师巩聂晁勾敖融冷訾辛阚那简饶空曾毋沙乜养鞠须丰巢关蒯相查后荆红游竺权逯盖益桓公').split(''),
)

/**
 * Words that start with a surname character but are ordinary vocabulary.
 * Extended empirically; extend when a new false candidate shows up in the
 * generated open_questions.md instead of trusting auto-detection blindly.
 */
export const NAME_STOPWORDS = new Set(`
后来 家里 家长 家庭 家人 家乡 曾经 能够 能力 那些 那个 那么 那时 那里 那种 终于 相处 相信 相关 相同
简单 简直 关系 关于 关心 关注 关键 游戏 游玩 也许 时候 时间 时刻 时期 时候 解决 解释 后面 后面 单纯 单位
平时 平常 平静 舒服 舒适 印象 麻烦 花钱 花园 国庆 纪念日 东西 容易 习惯 成了 成功 成长 成为 都在 尤其
高兴 万元 时代 毕竟 房里 花了 后天 别大 和我 和她 和他 都在 都能 都要 都会 都是 就是 就这 也就 也许
或许 可能 大概 确实 其实 真的 应该 必须 一定 肯定 开始 结束 继续 停止 完成 实现 达到 到达 回到 离开
出发 经过 穿过 走过 跑过 飞过 流过 划过 说过 写过 看过 读过 听过 想过 做过 拿过 路过 睡过 吃过 喝过
玩过 住过 呆过 待过 坐过 站过 等过 找过 问过 回过 给过 送过 买过 卖过 借过 还过 发过 收过 当时 当天
当然 当做 当成 当下 应付 应用 应对 感受 感觉 感谢 感动 感情 愿意 愿望 所以 所有 所在 所谓 抱歉 承受
承诺 承认 成就 成果 成绩 承担 明显 明白 明天 明亮 明明 明年 了解 了不起 于是 于是 于是 人家 人生 人们
工资 工作 安静 安排 安全 安慰 安慰 保持 保护 保证 报告 抱歉 北京 本来 本事 比较 比如 必须 必要 别人
不管 不仅 不过 不仅 不用 不要 不知道 不止 之后 之前 之间 之类 当然 地方 地球 地方 大学 大家 大概 大夫
大约 对待 对面 对于 发现 发展 反应 方式 方面 方法 方向 房间 非常 并非 分享 父亲 父母 感觉 刚才 告诉
根本 更加 公司 功夫 关系 关心 关于 观察 过程 过去 还是 还有 孩子 干净 感觉 刚才 告诉 根本 更加 公司
工资 工作 共同 估计 鼓励 关键 关系 关心 关于 观察 过程 过去 还是 还有 孩子 干净 感觉 刚才 告诉 根本
更加 公司 工资 工作 共同 估计 鼓励 关键 关系 关心 关于 观察 过程 过去 孩子 干净 聊天 良好的 恋人 恋爱
连接 联系 练习 了解 了了 老人 老家 老小 老实 老年 乐趣 类型 危险 外面 外语 完全 完成 完整 万一 网络
往后 往往 忘记 完全 危害 危机 危险 卫生间 未必 未来 文化 文件 文章 问题 稳定 无关 无论 无奈 无数
物质 吸引 希望 习惯 系统 细节 下去 夏天 先后 先生 现实 现在 相关 相信 相当 相对 相反 相同 箱子 消息
小孩 小姐 小学 小心 效率 校长 效果 新的 新闻 心理 心情 心事 心态 辛苦 欣赏 信号 信息 信心 兴趣 形成
行动 行为 行业 形式 幸福 幸运 性格 性质 需要 许多 学期 学生 学习 学校 学员 屋子 压力 研究 颜色 严格
严重 要求 也许 业务 业余 一边 一定 一段 一切 一样 一些 一直 一致 衣服 医生 医院 以后 以前 以上 以下
以为 意见 意识 意外 意义 因为 因此 音乐 应该 影响 永远 用户 优点 优势 由于 邮件 游戏 有关 有趣 有效
友谊 语言 遇到 原来 原因 远处 愿意 约会 阅读 运动 运气 运用 再次 再见 在乎 在家 暂时 早晨 早上 责任
怎么 增加 展开 照顾 照片 真正 正常 正好 正确 正式 正在 证据 支持 知道 直接 只能 只是 只要 只有 指出
至少 至于 中间 终于 种类 重点 重视 重要 周末 主动 主要 主意 住宿 注意 专家 专门 专业 转变 状况 准备
准确 桌子 仔细 自从 自动 自己 自然 自我 自由 自愿 总结 总是 足够 组成 组织 最后 最近 最终 作为 作用
做饭 作业 座位 做好 做回 坐着 坐着 走吧 走了 走去 走进 走出 走到 走在 喝酒 喝点 吃完 吃饭 吃点 上去
上课 上班 下班 上学 放学 下去 下雨 下来 上来 进来 出去 出来 回去 过来 起来 回来 来到 来到 来自 来说
起来 下去 上去 出去 进来 回来 过来 离开 开心 开会 开始 开车 看书 看到 看见 看法 看过 看看 看来 看来
起床 起来 起来 情绪 比如 比如 尤其 甚至 几乎 完全 确实 的确 其实 实在 到底 终于 究竟 毕竟 大概 也许
样子 方式 方法 方面 方向 地方 地区 地图 地位 地上 地下 地域 地址 场地 现场 场面 场面 人生 人口 人物
人员 人类 人们 人家 人大 人民 人才 人的 人间 人手 人 人心 人性 男人 女人 女生 男孩 女孩 男生 女友
男朋友 女朋友 女儿 儿子 父亲 母亲 哥哥 姐姐 弟弟 妹妹 爷爷 奶奶 姥姥 姥爷 外公 外婆 叔叔 阿姨 舅舅
姑姑 表哥 表姐 堂哥 堂姐 老师 同学 朋友 同事 老板 领导 经理 同事 医生 护士 司机 师傅 先生 女士 小姐
` .split(/\s+/).filter(Boolean))

/** Extra ordinary words that start with a surname character (manual, extend as needed). */
for (const w of `秋招 春招 焦虑 居然 越来越 从小 明确 清晰 意思 意义 生活 生命 生意 生日 生成 成绩 方式 方便 方案 无论 无法 无聊 无奈 明显 显然 显著 小时 少年 青年 年轻 男子 女子 咖啡 风险 风格 风景 马上 骨头 餐厅 鲜花 黄色 黄金 白天 白色 石头 石油 森林 高大 高楼 高处 机票 机会 机器 机场 机构 机关 模式 模仿 模拟 权力 权利 权益 检查 检测 检验 树林 树木 柳树 梅花 歌手 歌曲 童话 童年 童装 常常 常人 常见 常识 常规 去年 到处 到头 到期 列车 列举 列车 轮到 轮船 包子 包裹 包括 单位 单独 车队 车辆 车站 整合 整年 整个 夸奖 夸张 夸大 华丽 华为 华北 华南 华东 何况 何时 何必 胡说 胡乱 胡子 电梯 电脑 电视 电影 并且 并无 并未 奖金 金钱 钱包 钱财 高铁 高度 高级 高频 高效 高速 亮相 亮光 亮起 宽阔 宽慰 宽度 宽松 宽恕 突然 突发 突出 江苏 江西 广场 广告 广泛 广州 广西 广州 安静 安排 安全 安慰 保持 保护 保证 报告 本来 本事 比如 必须 必要 别人 不管 不仅 不过 不用 不要 不知道 不止 之后 之前 之间 之类 地方 地球 大学 大家 大概 大夫 大约 对待 对面 对于 发现 发展 反应 方式 方面 方法 方向 房间 非常 并非 分享 父亲 父母 感觉 刚才 告诉 根本 更加 公司 功夫 关系 关心 关于 观察 过程 过去 还是 还有 孩子 干净 共同 工资 工作 共同 估计 鼓励 关键 联系 练习 了解 老人 老家 老实 老年 乐趣 类型 危险 外面 外语 完全 完整 万一 网络 往后 往往 忘记 危害 危机 未来 文化 文件 文章 问题 稳定 无关 系统 细节 下去 夏天 先后 先生 现实 现在 相信 相当 相对 相反 相同 箱子 消息 小孩 小姐 小学 小心 效率 校长 效果 新闻 心理 心情 心事 心态 辛苦 欣赏 信号 信息 信心 兴趣 形成 行动 行为 行业 形式 幸福 幸运 性格 性质 需要 许多 学期 学生 学习 学校 学员 屋子 压力 研究 颜色 严格 严重 要求 业务 业余 一边 一定 一段 一切 一样 一些 一直 一致 衣服 医生 医院 以后 以前 以上 以下 以为 意见 意识 意外 因为 因此 音乐 应该 影响 永远 用户 优点 优势 由于 邮件 游戏 有关 有趣 有效 友谊 语言 遇到 原来 原因 远处 愿意 约会 阅读 运动 运气 运用 再次 再见 在乎 在家 暂时 早晨 早上 责任 怎么 增加 展开 照顾 照片 真正 正常 正好 正确 正式 正在 证据 支持 知道 直接 只能 只是 只要 只有 指出 至少 至于 中间 种类 重点 重视 重要 周末 主动 主要 主意 住宿 注意 专家 专门 专业 转变 状况 准备 准确 桌子 仔细 自从 自动 自己 自然 自我 自由 自愿 总结 总是 足够 组成 组织 最后 最近 最终 作为 作用 做饭 作业 座位 做好 坐着 喝酒 喝点 吃完 吃饭 吃点 上去 上课 上班 下班 上学 放学 下雨 下来 上来 进来 出去 出来 回去 过来 起来 回来 来到 来自 来说 离开 开心 开会 开始 开车 看书 看到 看见 看法 看过 看看 看来 起床 情绪 比如 尤其 甚至 几乎 确实 的确 其实 实在 到底 终于 究竟 毕竟 大概 样子 地方 地区 地图 地位 地上 地下 地域 地址 场地 现场 场面 人口 人物 人员 人类 人民 人才 人间 人手 人心 人性 男人 女人 女生 男孩 女孩 男生 男友 女友 女儿 儿子 叔叔 阿姨 舅舅 姑姑 表哥 表姐 堂哥 堂姐 老师 同学 朋友 同事 老板 领导 经理 医生 护士 司机 师傅 先生 女士 小姐`.split(/\s+/)) NAME_STOPWORDS.add(w)

/** Characters that rarely end a person name — used to drop noisy candidates. */
export const NAME_BAD_LAST = new Set('了着的过么呢吧啊吗们时候间里边面上中内头儿些点天年月日事人情心性化度力手法来去到成为有在是就都也还很不要会能可想说看听做吃喝买卖找给送让叫问答走跑飞睡住坐站等用拿放开起落出进回'.split(''))

/** Verbs / particles that typically follow a person name in diary prose. */
export const NAME_POST_HINTS = ['说', '讲', '问', '笑', '哭', '回', '发', '来', '去', '的', '也', '还', '很', '又', '就', '一起', '觉得', '表示', '告诉', '打', '陪', '帮', '给', '和', '跟', '在', '把', '被', '要', '想', '喜欢', '生气', '不开心', '开心', '借', '送', '写', '做', '吃', '买', '看', '听', '微信', '语音', '视频', '约', '聊', '住', '玩', '上班', '下班', '实习', '考研', '加班', '吐槽', '抱']

/** Prepositions that typically precede a person name. */
export const NAME_PRE_HINTS = ['和', '跟', '与', '对', '给', '问', '叫', '找', '陪', '让', '被', '向', '请', '帮', '是', '同', '男朋友', '女朋友', '喜欢', '觉得', '和我的', '跟我的', '和她的', '跟她的']

/** Positive / negative emotion lexicons. */
export const EMOTION_GROUPS = [
  { key: 'anxiety', label: '焦虑/紧张', words: ['焦虑', '紧张', '担心', '不安', '害怕', '恐慌', '慌', '压力', '喘不过气', '提心吊胆', '忐忑'] },
  { key: 'sadness', label: '低落/难过', words: ['难过', '伤心', '想哭', '哭了', '低落', '沮丧', '失落', '委屈', '心酸', '难受', '痛苦', '伤感', '鼻子一酸'] },
  { key: 'anger', label: '生气/烦躁', words: ['生气', '愤怒', '火大', '恼火', '烦躁', '烦死', '气死', '来气', '窝火'] },
  { key: 'fatigue', label: '累/耗竭', words: ['好累', '很累', '疲惫', '疲', '撑不住', '耗', '没劲', '困', '精疲力尽', '心累'] },
  { key: 'loneliness', label: '孤独/疏离', words: ['孤独', '寂寞', '没人', '一个人', '空落落', '疏离', '格格不入'] },
  { key: 'self-blame', label: '自责/内疚', words: ['自责', '内疚', '愧疚', '后悔', '不够好', '失败', '废物', '没用', '对不起'] },
]

export const POSITIVE_WORDS = ['开心', '高兴', '快乐', '满足', '幸福', '轻松', '放松', '舒服', '惬意', '充实', '成就感', '暖', '治愈', '期待', '兴奋', '激动', '自豪', '骄傲', '幸运']

export const CONFLICT_WORDS = ['吵', '吵架', '争吵', '争论', '争执', '冷战', '僵持', '不理', '摔门', '摔东西', '吼', '挂断', '无视', '对抗', '冲突', '翻脸', '憋屈', '赌气', '闹矛盾', '闹翻', '生气']

export const DECISION_WORDS = ['决定', '选择', '放弃', '离职', '拒绝', '答应', '报名', '签了', '签下', '接受', '定了', '不去了', '申请', '辞职', '搬去', '留下来', '分开']

export const ROUTINE_WORDS = ['吃饭', '睡觉', '起床', '跑步', '上班', '下班', '实验室', '上课', '开会', '做饭', '洗澡', '通勤', '地铁', '健身', '打游戏', '散步', '午睡', '加班', '吃饭', '起床']

export const REFLECTION_WORDS = ['觉得', '意识到', '明白', '想明白', '反思', '其实', '好像', '或许', '也许', '发现', '领悟', '回看', '回头看', '总结', '原来', '大概']

export const EVENT_WORDS = ['去了', '来到', '回到', '见了', '吃了', '喝了', '买了', '出发', '到达', '开始', '结束', '完成', '收到', '拿到', '面试', '答辩', '考试', '上课', '开会', '汇报', '搬家', '旅行', '参加', '报名', '决定', '去了', '来到']

export const TIME_WORDS = ['今天', '昨天', '前天', '明天', '晚上', '早上', '上午', '下午', '凌晨', '周末', '上周', '下周', '那天', '当时', '今年', '去年', '明天', '昨晚', '今晚', '刚才']

export const TRIGGER_PATTERNS = ['因为', '所以', '只要', '每次', '每当', '的时候', '导致', '之所以', '让我', '使我', '才', '一']

export const RECOVERY_WORDS = ['睡觉', '睡一觉', '跑步', '散步', '健身', '运动', '洗澡', '听歌', '音乐', '打游戏', '聊天', '写下来', '记录', '写日记', '独处', '发呆', '回家', '做饭', '看书', '读书', '冥想', '呼吸', '出门', '晒太阳', '喝咖啡', '喝点', '看剧', '看电影']

export const SDT_GROUPS = [
  { key: 'autonomy', label: '自主', words: ['自己决定', '我自己', '不想', '想做', '愿意', '自由', '被安排', '被迫', '要求我', '选择', '决定', '做主', '按自己', '主动', '独立'] },
  { key: 'competence', label: '胜任', words: ['搞定', '做成', '完成', '进步', '学会', '掌握', '拿下', '成功', '能力', '信心', '擅长', '胜任', '认可', '效率', '产出', '论文', '实验', '进度'] },
  { key: 'relatedness', label: '联结', words: ['陪', '一起', '聊天', '理解', '被理解', '回应', '联结', '孤独', '一个人', '朋友', '女朋友', '家人', '支持', '关心', '依靠', '分享', '倾诉'] },
]

export const ABC_WORDS = ['因为', '所以', '导致', '是因为', '说明', '意味着', '让我觉得', '我觉得', '结果', '造成', '如果', '才', '才会', '于是']

export const NARRATIVE_WORDS = ['以前', '小时候', '过去', '大学', '本科', '高中', '考研', '未来', '以后', '十年', '人生', '长大', '成熟', '身份', '角色', '我一直', '我好像', '我总', '从来', '回头看', '回看', '这些年', '那天', '曾经', '后来']

export const ATTACHMENT_BUCKETS = [
  { key: 'closeness', label: '寻求亲近/陪伴', words: ['想要', '想见', '抱', '黏', '陪', '一起', '亲密', '主动', '想念', '想她'] },
  { key: 'security', label: '关注回应与安全感', words: ['回消息', '回应', '在意', '安全感', '不安', '担心', '怕', '重视', '忽略', '冷淡', '是不是不爱', '爱不爱', '确定'] },
  { key: 'conflict', label: '冲突中的应对', words: ['吵', '冷战', '沉默', '不理', '离开', '摔', '哭', '道歉', '原谅', '和好', '哄', '僵', '生气', '妥协', '让步'] },
  { key: 'repair', label: '反思与修复', words: ['我也', '意识到', '反思', '是不是', '换位', '理解她', '站在', '沟通', '说开', '道歉', '坦诚', '改变'] },
]

export const SUPPORT_TYPES = [
  { key: 'emotional', label: '情感支持', words: ['陪', '听我', '安慰', '理解', '鼓励', '支持', '关心', '抱', '倾诉', '聊天', '开解', '劝我', '心疼'] },
  { key: 'instrumental', label: '工具性支持', words: ['帮', '修', '搬', '做饭', '带', '送', '借', '钱', '报销', '接', '安排', '收拾', '照顾', '做好'] },
  { key: 'informational', label: '信息支持', words: ['建议', '告诉', '提醒', '分享', '教', '讲', '分析', '推荐', '提醒我', '给我讲'] },
]

export const STRENGTH_WORDS = ['跑步', '运动', '健身', '游泳', '骑行', '写下来', '记录', '复盘', '计划', '早起', '读书', '看书', '学习', '做饭', '整理', '打扫', '聊天', '睡觉', '散步', '出门', '旅行', '爬山', '听歌', '游戏', '摄影', '咖啡', '冥想', '主动', '坚持', '反思', '觉察']

export const TENSION_WORDS = ['但是', '可是', '却', '不过', '明明', '矛盾', '挣扎', '拧巴', '代价', '一方面', '另一方面', '虽然', '可惜', '遗憾', '不得不', '既', '又', '一边']

export const TOPIC_SPECS = [
  { key: 'relationship', label: '亲密关系', words: ['女朋友', '女友', '女朋友', '恋爱', '在一起', '分手', '和好', '吵'] },
  { key: 'study_career', label: '学业与工作', words: ['论文', '实验', '导师', '组会', '答辩', '工作', '实习', '面试', 'offer', '秋招', '春招', '简历', '投递', '字节', '蚂蚁', '腾讯', '阿里', '美团', '大厂', '考研', '课程', '毕业', '开题', '投稿'] },
  { key: 'family', label: '家庭', words: ['妈妈', '爸爸', '爸妈', '家里', '家人', '老家', '父母', '妈妈', '爸爸'] },
  { key: 'body', label: '身心状态', words: ['累', '睡', '身体', '头疼', '胃', '生病', '健身', '跑步', '体重', '感冒', '发烧', '医院', '吃药'] },
  { key: 'friends', label: '朋友与社交', words: ['朋友', '同学', '舍友', '室友', '聚会', '聊天', '出去玩', '生日', '跨年', '约'] },
  { key: 'future', label: '未来与规划', words: ['未来', '以后', '明年', '规划', '打算', '目标', '方向', '毕业', '跨年', '决定', '选择'] },
  { key: 'self_reflection', label: '自我觉察', words: ['意识到', '反思', '觉得', '明白', '其实', '好像', '成长', '改变', '接纳', '允许'] },
]

/** High-risk expressions: surface only a fixed "注意 + 需本人确认" line, never advice. */
export const RISK_TERMS = ['自杀', '轻生', '不想活', '活不下去', '伤害自己', '自残', '割腕', '跳楼', '结束生命', '活着没意思', '想死', '去死', '死了算了', '没有意义再活']

/** Clinical labels that must never appear in generated output (no diagnosis policy). */
export const CLINICAL_TERMS = ['抑郁症', '焦虑症', '双相', '躁郁', '多动症', '自闭症', '孤独症', '强迫症', '创伤后应激', 'PTSD', '回避型依恋', '焦虑型依恋', '依恋障碍', '人格障碍', '偏执型', '精神病', '心理疾病', '精神疾病', '神经症', '边缘型人格', 'NPD', 'BPD', '确诊', '患有', '病症', '症状']

/** Imperative / preaching phrases forbidden in generated output. */
export const BANNED_PHRASES = ['你应该', '建议你', '你必须', '你一定要', '你就是', '你根本', '你天生', '你有病', '你要学会', '你需要学会', '你就应该', '赶紧分', '赶紧分手']


/* ------------------------------------------------------------------ */
/* Major events (timeline v2, R3)                                      */
/* ------------------------------------------------------------------ */

/** Places a life event can move between. Ordered longest-first at match time. */
export const PLACES = [
  '深圳', '北京', '河北', '上海', '杭州', '广州', '成都', '武汉', '南京', '西安', '苏州', '天津', '重庆',
  '长沙', '厦门', '青岛', '合肥', '福州', '昆明', '济南', '郑州', '沈阳', '哈尔滨', '长春', '石家庄', '廊坊',
  '保定', '秦皇岛', '张家口', '唐山', '香港', '澳门', '台北', '珠海', '佛山', '东莞', '宁波', '无锡', '南昌',
  '太原', '贵阳', '南宁', '海口', '兰州', '银川', '西宁', '大连', '烟台', '温州', '嘉兴', '泉州', '大厂', '老家',
]

/** Strong movement signals: dwelling / migration, not a one-day visit. */
export const MOVE_STRONG = /搬(?:家|走|到|去|来|进)|住进|入住|定居|动身(?:去|前往)|回到|回了|回(?:深圳|北京|河北|上海|老家|家)|从[^，。；！？]{2,8}(?:搬到|搬去|来到|到|去了|回)[^，。；！？]{2,8}/
export const MOVE_WEAK = /(?:来到|来到这|去了|到了|来了|来|去)[^，。；！？]{0,4}(?:深圳|北京|河北|上海|杭州|广州|成都|武汉|南京|西安|苏州|天津|重庆|长沙|厦门|青岛|合肥|福州|昆明|济南|郑州|沈阳|哈尔滨|长春|石家庄|廊坊|保定|张家口|唐山|大连|烟台|温州|香港|澳门|台北)/
export const DWELL_WORDS = ['小区', '租房', '合租', '住下', '住几天', '待了', '住进', '安顿', '搬']

/**
 * Milestone patterns, in priority order. Each produces a short title (≤ 20 chars)
 * and a default summary. `neg` guards against "还没拿到 offer" style statements.
 */
export const MILESTONE_PATTERNS = [
  { re: /中期答辩|开题答辩|预答辩|毕业答辩|转正答辩/, title: (m) => m[0] },
  { re: /(?:结束时|结束了|结束|拿到|通过|完成)[^，。；！？]{0,8}转正|转正(?:通过|成功|结束)/, title: () => '转正' },
  { re: /(?:拿到|收到|签了|签下|accept)[^，。；！？]{0,10}offer|offer[^，。；！？]{0,4}(?:到手|下来)/i, title: () => '拿到 offer', neg: /(?:没|没有|还没|没拿到|未)[^，。；！？]{0,6}(?:拿到|收到|正式)?\s*offer/i },
  { re: /(?:拿到|获得|评上|得了)[^，。；！？]{0,8}奖学金|校级奖学金|国家奖学金/, title: () => '拿到奖学金' },
  { re: /(?:论文|文章)[^，。；！？]{0,12}(?:中稿|接收|录用|发表|accepted)|(?:中稿|accepted)[^，。；！？]{0,6}/i, title: () => '论文中稿' },
  { re: /(?:结束|开始)(?:了)?[^，。；！？]{0,4}(?:实习|工作)|实习(?:结束|开始|转正)|(?:入职|离职|辞职)(?:了|手续|完成)|正式(?:入职|离职|辞职)/, title: (m) => (/结束/.test(m[0]) ? '结束实习' : /开始/.test(m[0]) ? '开始实习' : /离职|辞职/.test(m[0]) ? '离职' : /入职/.test(m[0]) ? '入职' : m[0].slice(0, 12)) },
  { re: /开学|入学|报到|毕业(?:了|答辩|典礼)|顺利毕业/, title: (m) => m[0].replace(/了$/, '') },
  { re: /(?:被录取(?:了)?|录取通知书|拟录取|保研|考上|考研(?:上岸|结束|成功))/, title: () => '考研录取' },
  { re: /答辩(?:通过|结束|完成)/, title: (m) => m[0] },
  { re: /(?:获奖|拿了?奖|一等奖|二等奖|三等奖|竞赛)[^，。；！？]{0,6}(?:获奖|拿了?奖|一等奖|二等奖|三等奖)?/, title: () => '获奖' },
]

/** Relationship turning points. */
export const RELATIONSHIP_WORDS = /表白|确认关系|分手|复合|见家长|订婚|求婚|在一起了|在一起吧/

/** Conflict words for the major timeline (more specific than the lexicon above). */
export const MAJOR_CONFLICT_WORDS = /吵架|吵了一架|大吵|大吵一架|吵起来|吵了起来|吵过|争吵|争执|冷战|闹矛盾|翻脸|赌气|摔门|吵/

/** Healed / repaired after a conflict. */
export const HEALED_WORDS = /和好|和好如初|复合/

/** Words marking a time span instead of an exact day. */
export const PERIOD_WORDS = /这几个月|这段时间|前几个月|这几个星期|这一阵|前段时间|那段日子|一个多月|好几个月/

/** Minor / non-major actions used to reject weak move candidates ("去北京玩了"). */
export const SHORT_VISIT_WORDS = /玩|旅个游|旅游|出差|开会|考试|面试|转机|路过|顺路/
